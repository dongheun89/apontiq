# Roadmap de Produto

## Norte

Apontiq deve ser a camada de entrega, leitura e acompanhamento para revisões técnicas
geradas por IA. O PR recebe um comentário curto; o Apontiq guarda o review completo,
com controle de acesso, visual consistente e contexto navegável.

## Público Inicial

- Tech leads e devs que usam IA para revisar PRs.
- Times pequenos que querem compartilhar reviews longos sem poluir o PR.
- Consultorias ou revisores que entregam auditorias técnicas para terceiros.

## Fase 1 — Fluxo Manual Forte

Objetivo: tornar o fluxo atual confortável sem integração externa obrigatória.

- Criar/importar review estruturado.
- Atribuir viewers por login.
- Copiar comentário curto para PR com link para o review completo.
- Tela pós-criação com link, cópia e confirmação de viewers.
- Permitir upload de `.md` e `.json`.
- Permalinks por finding.
- Status por finding com filtro, edição por admin e visualização por viewer.
- Histórico simples de alterações de status.
- Syntax highlight nas sugestões de código.
- Magic link de uso único para viewers.
- Convite por email usando magic links, ativado apenas com provider configurado.
- Filtros por categoria e arquivo.
- Comentários internos por finding.
- Visões agregadas para acompanhar progresso por status, categoria e arquivo.
- Base de internacionalização com `pt-BR` e `en` para email e comentário PR.
- Contrato inicial para migração SQLite.

## Fase 2 — Acompanhamento

Objetivo: transformar o review em instrumento de trabalho, não só documento.

- Histórico consolidado entre reviews e evolução ao longo do tempo.
- Priorização por responsável, prazo ou decisão quando houver workflows de time.

## Trilha Técnica — Arquitetura

Objetivo: reduzir acoplamento antes de escalar produto, frontend e backend.

- Extrair use cases e ports de domínio mantendo Node stdlib.
- Definir API JSON paralela à UI server-rendered atual.
- Evoluir para monorepo com `apps/api` em NestJS e `apps/web` em React/Vite.
- Manter domínio e aplicação sem dependência de framework.
- Validar Postgres no sandbox Wasmer; manter SQLite como caminho local/single-node quando
  houver disco persistente.

## Fase 3 — Integrações

Objetivo: reduzir trabalho manual com GitHub/GitLab sem perder controle.

- Publicar comentário curto por token manual.
- Importar metadados de PR.
- Avaliar GitHub App quando houver necessidade real de produto.
- Expandir internacionalização para UI completa antes de escalar aquisição.

## Fase 4 — Produto Hospedável

Objetivo: preparar operação fora do uso local.

- Operar runtime Postgres externo no Wasmer; considerar SQLite apenas em host single-node
  com disco persistente.
- Manter Wasmer como sandbox gratuito e decidir host/persistência de produção quando o
  uso sair de testes efêmeros.
- Backups, migrações e logs estruturados.
- Organização/workspace, convites e papéis.
- Preferência de idioma por usuário/workspace.
- Deploy documentado e seguro.

## Trilha Produto — Internacionalização

Objetivo: permitir que o Apontiq seja usado por times em português e inglês sem duplicar
telas nem templates.

- Definir idioma inicial suportado: `pt-BR` como padrão e `en` como próximo.
- Externalizar textos de UI, emails, comentários PR e documentação embutida.
- Manter conteúdo do review no idioma enviado pelo usuário, sem tradução automática
  implícita.
- Revisar formatos sensíveis a locale: datas, horários, pluralização e severidades.
- Adicionar critério de aceite para novas features: nenhuma string user-facing hardcoded
  sem passar pela camada de i18n.
