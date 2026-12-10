# Registrar a decisão: `apontiq reply`

Responde na thread de um achado com a sua conta, no formato que o `status` reconhece ([ADR-0005](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0005-fechamento-mecanico-primeiro.md)). Nunca resolve a thread.

```bash
apontiq reply a-94181a2 --sha 3f9c2ab                 # "Corrigido em 3f9c2ab."
apontiq reply a-94181a2 --refuse "fora do escopo"     # "Não vou aplicar: fora do escopo"
apontiq reply a-94181a2 --sha 3f9c2ab --dry-run       # mostra sem publicar
```

```
$ apontiq reply a-94181a2 --sha 3f9c2ab --dry-run
Buscando o PR #1 de dono/nome…
[dry-run] Responderia ao achado a-94181a2 (app/graphql/mutations/export_invoices.rb) do PR #1:
Corrigido em 3f9c2ab.
```

No sucesso, sem `--dry-run`, imprime o link da resposta.

## Idioma da resposta

A resposta sai no [idioma](/pt-BR/comandos/#idioma) da CLI, como os avisos e os erros próprios do comando: `Corrigido em <sha>.` e `Não vou aplicar: <motivo>` em pt-BR, `Fixed in <sha>.` e `Won't apply: <reason>` em inglês. O `--message` vem depois dessa frase, do jeito que você escreveu.

```
$ APONTIQ_LANG=en apontiq reply a-94181a2 --sha 3f9c2ab --dry-run
Fetching PR #1 of owner/name…
[dry-run] Would reply to finding a-94181a2 (app/graphql/mutations/export_invoices.rb) on PR #1:
Fixed in 3f9c2ab.
```

O `status` reconhece as duas formas, então respostas nos dois idiomas convivem na mesma thread, num time em que cada pessoa roda a CLI no seu idioma. O SHA fecha o achado qualquer que seja a frase em volta dele ([ADR-0011](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0011-idioma-da-cli.md)), e a recusa sem SHA, nas duas línguas, segue pelo veredito do classificador. O SHA vem primeiro: um motivo que cita um commit do PR, escrito pelo autor do PR ou do commit, fecha o achado como corrigido mesmo num `--refuse` ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)).

## Opções

| Opção | Padrão | O que faz |
|---|---|---|
| `<id>` | — | Id que o `status` mostra (`a-f750f21`; aceita também sem o `a-`, como saía antes), ou o id completo da thread |
| `--sha <sha>` | — | Commit do PR que corrige o achado (7 a 40 caracteres) |
| `--refuse <motivo>` | — | Por que você não vai aplicar. Exatamente um entre `--sha` e `--refuse` |
| `--message <texto>` | — | Texto extra depois da frase padrão |
| `--pr <n>` | PR aberto da branch atual | Número do PR |
| `--repo <dono/nome>` | remote `origin` | Repositório |
| `--force` | — | Responde mesmo numa thread que não pede resposta (veja abaixo) |
| `--dry-run` | — | Mostra a resposta, o alvo e o aviso, sem publicar |

O `--sha` precisa ser um commit do PR; se ainda não foi enviado, o comando pede `git push`. Id desconhecido ou ambíguo dá erro apontando para `apontiq status`.

## Conta que não fecha pelo SHA

O `reply` responde pela conta do token (`gh` ou `GH_TOKEN`), em geral a sua, que é a autora do PR ou do commit. Quando ela não é nenhuma das duas (você respondendo no PR de um colega por um commit dele, ou um token de bot), o SHA não fecha o achado ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)). O comando avisa antes de responder, também no `--dry-run`, e responde mesmo assim:

```
A resposta sai pela conta zeca, que não fecha o achado pelo SHA: só o autor do PR (ana) e o autor do commit 3f9c2ab (carla) fecham. O estado vai depender do classificador ler a resposta como aceite. Para fechar pelo SHA, peça para ana ou carla responder.
```

## Thread que não pede resposta

Antes de publicar, o `reply` calcula o estado da thread como o `status` faria e para, com um aviso, quando ela já tem uma decisão registrada (corrigida ou recusada):

```
Esta thread já está corrigida. Para responder mesmo assim, use --force.
```

Thread resolvida sem registro ou alterada sem registro passa sem aviso: a resposta é o registro que falta. É o caso comum, porque o push da correção muda a linha comentada e desatualiza a thread antes do `reply --sha`.

Com `--force`, o aviso sai e a resposta é publicada. No `--dry-run`, o aviso aparece e nada é publicado. O `reply` nunca chama o classificador: o estado vem dos sinais mecânicos (SHA de commit do PR citado numa resposta do autor do PR ou do commit, thread resolvida, thread desatualizada) e do veredito que já estiver no cache. Duplicata não dispara o aviso: um grupo só sai de Pendentes quando cada thread dele tem a sua decisão, então responder a cada uma é o fluxo normal do `resolve`.
