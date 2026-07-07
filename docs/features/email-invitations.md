# Feature: Convites por Email

## Problema

O admin já consegue gerar magic links, mas precisa copiar e enviar o link manualmente para
cada colega. Isso funciona, porém adiciona atrito quando há muitos viewers ou quando o
Apontiq começa a virar um fluxo mais recorrente.

## Objetivo

Permitir que o admin envie um convite por email para um viewer existente, reutilizando o
magic link de uso único e mantendo o link manual como fallback.

## Escopo

- Incluído: botão de envio no painel quando `EMAIL_PROVIDER_URL` está configurado; criação
  de magic link; envio via POST JSON para provedor externo; fallback manual se o envio
  falhar; API JSON equivalente.
- Fora de escopo: servidor SMTP próprio, fila/retry persistente, templates editáveis,
  criação automática de usuário por convite e sincronização com calendário/chat.

## Fluxo

1. Admin configura `EMAIL_PROVIDER_URL` e, opcionalmente, `EMAIL_PROVIDER_TOKEN`,
   `EMAIL_FROM`, `EMAIL_SUBJECT` e `APP_LOCALE`. Para Resend, use
   `EMAIL_PROVIDER_URL=https://api.resend.com/emails`, `EMAIL_PROVIDER_TOKEN` com a API
   key e `EMAIL_FROM` com um domínio verificado.
2. Admin acessa o painel e clica em `Enviar convite` para um viewer.
3. Sistema cria um magic link de uso único e envia um payload JSON ao provedor configurado.
4. Se o envio der certo, a tela confirma e ainda mostra o link como fallback.
5. Se o envio falhar, a tela mostra o erro e permite copiar o link manualmente.

## Interface e Dados

- Rotas HTML: `POST /admin/users/:id/invitations`.
- API JSON: `POST /api/viewers/:id/invitations`.
- Configuração: `EMAIL_PROVIDER_URL`, `EMAIL_PROVIDER_TOKEN`, `EMAIL_FROM`,
  `EMAIL_SUBJECT`, `APP_LOCALE`.
- O token cru continua aparecendo só na resposta/tela de criação; o store persiste apenas
  `tokenHash`.

## Critérios de Aceite

- [x] Sem `EMAIL_PROVIDER_URL`, o envio fica desativado e não cria magic link.
- [x] Com provedor configurado, o app envia payload JSON com `to`, `subject`, `text`,
  `html`, `from` opcional e metadados (`tags` no Resend).
- [x] Texto do convite usa `APP_LOCALE`; `EMAIL_SUBJECT` sobrescreve o assunto quando
  configurado.
- [x] Token cru não é persistido no store ativo.
- [x] Falha no provedor preserva link manual para fallback.
- [x] API JSON e UI server-rendered preservam CSRF e permissão de admin.
- [x] README, docs internas e contratos de API foram atualizados.
- [x] `npm test` cobre use case e fluxo de API com provedor fake.

## Notas Técnicas

O adapter HTTP evita dependência nova de SMTP. Um provedor real pode ser Resend, um
webhook interno, uma função serverless ou serviço de email que aceite POST JSON. Quando a
URL contém `resend.com`, metadados são enviados como `tags`.
