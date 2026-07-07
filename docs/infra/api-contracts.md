# Contratos HTTP JSON

A API JSON vive em `/api/*` e roda em paralelo à UI server-rendered. Ela usa os mesmos
cookies, gates de acesso e use cases das telas atuais.

## Autenticação e CSRF

- Sessão: cookie `sid`, assinado pelo backend.
- CSRF: chame `GET /api/session` para receber o cookie `csrf` e o valor `csrf`; em toda
  mutação envie o header `X-CSRF-Token` com o mesmo valor.
- Corpo: `Content-Type: application/json`.
- Erros seguem `{ "ok": false, "error": "codigo" }`; erros de validação incluem
  `errors: string[]`.

## Sessão

| Método | Rota | Acesso | Entrada | Saída |
|---|---|---|---|---|
| GET | `/api/session` | pública | - | `{ ok, user, csrf }` e cookie `csrf` |
| POST | `/api/session` | pública + CSRF | `{ email, password }` | `{ ok, user }` e cookie `sid` |
| DELETE | `/api/session` | login + CSRF | - | `{ ok }` e remove `sid` |

## Reviews e Assignments

| Método | Rota | Acesso | Entrada | Saída |
|---|---|---|---|---|
| GET | `/api/reviews` | login | - | lista reviews visíveis; admin recebe `assignedViewerIds` |
| POST | `/api/reviews` | admin + CSRF | `{ format, title?, subtitle?, source?, bodyHtml?, viewerIds? }` | review criado |
| GET | `/api/reviews/:id` | login + acesso | - | review completo, status, histórico e comentários |
| PUT | `/api/reviews/:id` | admin + CSRF | mesmos campos da criação | review atualizado |
| DELETE | `/api/reviews/:id` | admin + CSRF | - | `{ ok }` |
| GET | `/api/reviews/:id/assignments` | admin | - | `{ reviewId, viewerIds }` |
| PUT | `/api/reviews/:id/assignments` | admin + CSRF | `{ viewerIds }` | assignments persistidos |
| GET | `/api/reviews/:id/pr-comment` | login + acesso | - | `{ comment }` |
| PUT | `/api/reviews/:id/findings/:findingId/status` | admin + CSRF | `{ status }` | status, `previous`, `changed`, `event` |
| GET | `/api/reviews/:id/comments` | login + acesso | - | `{ comments }` ordenados por criação |
| POST | `/api/reviews/:id/findings/:findingId/comments` | login + acesso + CSRF | `{ body }` | comentário criado |

`status` aceita `open`, `resolved`, `ignored` ou `discussing`.
Comentários são internos ao Apontiq nesta fase, limitados a 2000 caracteres e não
sincronizam com GitHub/GitLab.

## Viewers e Magic Links

| Método | Rota | Acesso | Entrada | Saída |
|---|---|---|---|---|
| GET | `/api/viewers` | admin | - | viewers sem `passwordHash` |
| POST | `/api/viewers` | admin + CSRF | `{ email, password }` | viewer criado |
| DELETE | `/api/viewers/:id` | admin + CSRF | - | `{ ok }` |
| GET | `/api/viewers/:id/magic-links` | admin | - | links ativos do viewer |
| POST | `/api/viewers/:id/magic-links` | admin + CSRF | - | `{ token, magicUrl, link }` |
| POST | `/api/viewers/:id/invitations` | admin + CSRF | - | envia email e retorna `{ token, magicUrl, link, sent }` |
| DELETE | `/api/magic-links/:id` | admin + CSRF | - | link revogado |
| POST | `/api/magic-links/consume` | pública + CSRF | `{ token }` | `{ user, link }` e cookie `sid` |

O `token` só aparece na criação/consumo. O store persiste apenas o hash.

Convites por email exigem `EMAIL_PROVIDER_URL`. O app envia `POST` JSON para esse
endpoint com `to`, `subject`, `text`, `html`, `from` opcional e metadados. Para Resend,
use `https://api.resend.com/emails`; `EMAIL_PROVIDER_TOKEN` vira `Authorization: Bearer`
e metadados são enviados como `tags`. O texto segue `APP_LOCALE`, exceto quando
`EMAIL_SUBJECT` sobrescreve o assunto. Se o provedor falhar, a API retorna
`502 email_send_failed` com `magicUrl` para fallback manual.

## Settings e IA

| Método | Rota | Acesso | Entrada | Saída |
|---|---|---|---|---|
| GET | `/api/settings` | admin | - | `{ settings, ai }` |
| PUT | `/api/settings` | admin + CSRF | `{ temperature, maxTokens }` | settings persistidos |
| POST | `/api/ai/validate` | admin + CSRF | `{ source }` | `{ ok, errors? }` |
| POST | `/api/ai/format` | admin + CSRF | `{ source, temperature?, maxTokens? }` | `202 { jobId }` ou erro se IA desativada |
| GET | `/api/ai/format/:jobId` | admin | - | `{ status, result?, errors, elapsedMs }` |

## Exemplo Curl

```bash
B=http://localhost:4000
J=cookies.txt

SESSION=$(curl -s -c $J $B/api/session)
CSRF=$(node -e 'process.stdin.on("data",d=>console.log(JSON.parse(d).csrf))' <<< "$SESSION")

curl -s -b $J -c $J -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \
  -d '{"email":"admin@example.com","password":"password"}' \
  $B/api/session

curl -s -b $J -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \
  -d '{"format":"structured","source":"---\ntitle: Demo\n---\n\n## high · correctness · Falha\n\nDetalhe.","viewerIds":[]}' \
  $B/api/reviews
```
