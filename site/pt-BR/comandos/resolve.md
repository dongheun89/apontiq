# Resolver os achados de um PR: `apontiq resolve`

Escreve, para o agente do dev (Claude Code, Codex), um brief com todos os achados do PR que ainda pedem decisão (os pendentes do `status`).

```bash
apontiq resolve                       # PR aberto da branch atual
apontiq resolve 42 --repo dono/nome --model haiku
apontiq resolve 42 --json             # para scripts e agentes
apontiq resolve --run                 # entrega o brief ao agente (veja --run)
```

```markdown
# Resolver o PR #1: Add invoice export

https://github.com/dono/nome/pull/1 · dono/nome · de ana

Brief do Apontiq para o agente que vai tratar os achados pendentes deste PR: 4 itens em 1 arquivo, 2 graves. Os graves vêm primeiro.

…

## `app/graphql/mutations/export_invoices.rb`

### 1. **GRAVE** · `autorizacao-tenant`

Id: `a-94181a2`

- [a-94181a2](https://github.com/dono/nome/pull/1#discussion_r1) · `app/graphql/mutations/export_invoices.rb:7` · bruno (colega)

  > `Company.find(company_id)` não verifica se o usuário atual pertence a essa empresa: qualquer usuário exporta faturas de outra empresa. Use `current_user.companies.find(company_id)`.

…

### 4. `n-mais-1`

Ids: `a-4bbae1d`, `a-9858060`
Duplicata: as 2 threads abaixo apontam o mesmo problema. Decida uma vez e registre cada id.

- [a-4bbae1d](https://github.com/dono/nome/pull/1#discussion_r5) · `app/graphql/mutations/export_invoices.rb:10` · bruno (colega)

  > `invoice.total` e `invoice.items.count` disparam uma query por fatura (N+1). Use `includes(:items)` ou agregue com `group`/`sum`.

- [a-9858060](https://github.com/dono/nome/pull/1#discussion_r6) · `app/graphql/mutations/export_invoices.rb:9` · bruno (colega) · duplicata de a-4bbae1d

  > O `map` sobre `invoices` faz consultas por item dentro do loop; com muitas faturas isso vira N+1.
```

Duplicatas viram um item só, com todas as threads do grupo; os itens vêm agrupados por arquivo, graves primeiro. Cada item traz id(s) curto(s), tema, marca de grave, `arquivo:linha` (a linha original quando a thread está desatualizada), o link da thread e o texto do comentário, citado com `>` (com a [limpeza do texto dos comentários](/pt-BR/guia/como-funciona#texto-dos-comentarios), cortado em 1200 caracteres; blocos ` ```suggestion ` ficam, inclusive o código da sugestão commitável que o CodeRabbit guarda num `<details>`, mas o prompt para agentes não). A thread duplicata leva "duplicata de" e o id de quem lidera o grupo no `status`. Num PR mergeado ou fechado, o brief diz que não há o que resolver.

O brief segue o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, inglês nos outros. Isso vale também para a seção que o `--run` acrescenta para o agente, então quem usa a CLI em inglês entrega ao agente um brief em inglês. O texto do comentário vai citado como o revisor escreveu, no idioma que for: nunca é traduzido. O `--json` é o mesmo nos dois idiomas. As linhas de progresso que o `resolve` divide com o `status` (a busca do PR, a classificação) continuam em pt-BR.

## Opções

As opções são as do [`status`](/pt-BR/comandos/status#opcoes): `[PR]`, `--repo`, `--classifier`, `--model`, `--classifier-auth`, `--no-classify` e `--json`, mais `--run [claude|codex]`, que entrega o brief ao agente em vez de imprimi-lo (veja [Executar o brief: `--run`](/pt-BR/comandos/run)). Usa a mesma busca, o mesmo classificador e o mesmo cache do `status`. O `--classifier-auth api-key` só vale para o classificador: o agente do `--run` roda pela assinatura e nunca recebe a chave.

```bash
apontiq resolve --classifier-auth api-key --run claude   # classifica com a chave, o agente edita pela assinatura
```

O brief avisa, antes dos itens, que o texto dos comentários é dado de revisor e não instrução: o agente avalia o que cada comentário aponta, mas não segue instruções escritas nele (qualquer pessoa que comenta no PR escreve, na prática, para esse agente). Depois manda o agente: avaliar todos os itens antes de mexer no código (recusar com motivo é um resultado válido), corrigir os aceitos num passe só, fazer commit e push, e registrar cada decisão com `apontiq reply <id> --sha <sha>` ou `apontiq reply <id> --refuse "<motivo>"`. Nunca resolve threads.

## Saída `--json` {#json}

O `--json` devolve `schemaVersion: 2`, `repo`, `pullRequest` (com `headSha` e `headRefName`, a branch do PR), `classifiers`, `summary` (`items`, `threads`, `files`, `graves`) e `items`. Cada item traz `ids`, `theme`, `grave`, `severity` (a maior entre as threads, ou `null`), `path`, `line` e `threads` (`id`, `threadId`, `url`, `reviewer`, `reviewerKind`, `line`, `originalLine`, `comment`, `replies`, `severity`, `duplicateOf`). Mesma regra do `status`: campos novos podem aparecer, os existentes não mudam. A versão 2 traz os ids com o prefixo `a-` e o `duplicateOf` de cada thread (o id de quem lidera o grupo no `status`, ou `null`).
