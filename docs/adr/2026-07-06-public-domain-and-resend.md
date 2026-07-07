# ADR: Domínio Público e Email Transacional

- Status: Aceita
- Data: 2026-07-06

## Contexto

O nome atual, Apontiq, é funcional para o repositório, mas é genérico para marca,
domínio e entregabilidade de email. O produto precisa enviar convites por email usando
magic links, e provedores como Resend exigem um domínio verificado para envio confiável.

## Decisão

Usar **Apontiq** como nome público e `apontiq.com` como domínio principal. O domínio foi
registrado e o DNS será gerenciado no Cloudflare. Se o custo permitir, registrar também
`apontiq.dev` e `apontiq.com.br` como proteção.

Para email transacional, usar Resend com o domínio raiz verificado e Return-Path dedicado:

- Domínio do produto: `apontiq.com`.
- App futuro: `app.apontiq.com`.
- Domínio verificado no Resend: `apontiq.com`.
- Return-Path/bounces: `send.apontiq.com`.
- Remetente inicial: `Apontiq <reviews@apontiq.com>`.

O nome interno do repositório e textos existentes podem continuar como Apontiq até uma
decisão separada de rename de produto/código.

## Alternativas Consideradas

- Manter Apontiq: rejeitado para marca/domínio por ser genérico e ter colisões
  prováveis de busca.
- Usar `reviews@mail.apontiq.com`: rejeitado para a primeira configuração porque o domínio
  raiz já foi cadastrado no Resend e `send.apontiq.com` cobre Return-Path/bounces.
- Aponteo: bom nome, mas menos conectado ao posicionamento dev-tool.
- CodeReviso: claro, porém mais limitado a código e menos forte como marca.
- Diffara ou Revia: rejeitados por sinais de colisão pública em buscas rápidas.

## Consequências

- Positivas: marca mais própria, domínio memorável, DNS em Cloudflare e remetente limpo
  (`reviews@apontiq.com`) para convites.
- Negativas: `app.apontiq.com` começa como sandbox efêmero na Wasmer; para reviews
  definitivos ainda falta persistência real. Links enviados por email dependem da URL
  pública usada para acessar o app.
- Riscos ou pontos de revisão: marca ainda precisa ser confirmada no INPI e em buscas
  públicas antes de uso comercial mais amplo.

## Revisão

Reavaliar após o primeiro envio real pelo Resend e antes de renomear textos/código de
Apontiq para Apontiq.
