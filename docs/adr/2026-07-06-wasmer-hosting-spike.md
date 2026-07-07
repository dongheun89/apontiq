# ADR: Wasmer Como Sandbox de Teste

- Status: Aceita para sandbox efêmero; rejeitada para dados reais no runtime JSON
- Data: 2026-07-06

## Contexto

O Apontiq precisa de uma URL pública para que convites por email e comentários de PR não
apontem para `localhost`. O custo inicial deve ser o menor possível, mas o app ainda usa
Node.js direto e começou persistindo estado em `data/db.json`, o que exige cuidado com
runtime, secrets e concorrência de escrita.

## Decisão

Usar Wasmer como sandbox gratuito para validar acesso público, Resend, domínio e fluxo
admin/viewer, mas sem tratar esse ambiente como fonte de verdade. O manifesto usa
`DATA_FILE=/tmp/review-hub/apontiq-sandbox-db.json`, sem volume persistente, e o pacote
usa `wasmer/edgejs-quickjs` para executar o servidor Node atual.

Resultado do spike: a CLI autenticada validou o pacote, criou o app
`apontiq-review-hub` e publicou a URL
`https://apontiq-review-hub.wasmer.app`. `/healthz` e `/login`
retornaram `200`. O teste local exige `wasmer run --net .`; sem `--net`,
`node:http.listen` falha com `ENOTSUP`.

O deploy stateful com volume foi recusado nas regiões com volume testadas. Por isso,
Wasmer fica aceita apenas para teste efêmero enquanto o deploy depender de JSON em
`/tmp`; o caminho para dados reais é validar Postgres externo.

## Alternativas Consideradas

- Cloudflare Tunnel: mais simples e gratuito, mas exige máquina local ligada e não é
  hospedagem real.
- VPS pequena: previsível para Node + arquivo local, mas tem custo e mais operação.
- Render/Fly: bons caminhos pagos, porém plano gratuito/persistência não encaixam bem no
  JSON store atual.
- Wasmer: plano gratuito atraente, SSL/domínio/Edge; funciona como sandbox com
  `edgejs-quickjs`, mas persistência com volume ficou bloqueada para novos apps.

## Consequências

- Positivas: custo zero para validar URL pública, convite por email, login e fluxo de
  produto sem depender do notebook local.
- Negativas: dados podem ser perdidos em restart/redeploy; não usar para reviews
  definitivos.
- Riscos ou pontos de revisão: comandos de secrets da CLI falharam com `app not found`;
  volumes da Wasmer não são ideais para bancos ou múltiplos writers; São Paulo ainda não
  oferece volumes, e `us-socal1`/`be-mons1` recusaram novos apps no deploy de 2026-07-06.

## Revisão

Reavaliar para uso com dados reais quando o app usar Postgres externo validado no
`edgejs-quickjs`, quando a Wasmer aceitar volumes confiáveis para este app ou quando outro
banco suportado pela plataforma encaixar melhor.
