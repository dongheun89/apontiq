# Próximas Ações

Este backlog orienta próximos `/goal`. Cada item deve virar uma spec em `docs/features/`
antes de implementação, exceto ajustes pequenos e óbvios.

## Concluído Recentemente

- **Tela de sucesso pós-criação**
  - Mostra link do review, botão `Comentário PR`, botão `Abrir review` e viewers atribuídos.
  - Reduz ida e volta ao painel após criar um review.

- **Upload de `.md` e `.json`**
  - Permitir importar review estruturado por arquivo.
  - Manter textarea para edição/revisão antes de salvar.

- **Permalinks por finding**
  - Adicionar âncoras estáveis para cada finding.
  - Permitir apontar um colega direto para um achado específico.

- **Status por finding**
  - Aberto, resolvido, ignorado e em discussão.
  - Admin edita; viewer visualiza; filtros combinam status, severidade e busca.

- **Testes automatizados mínimos**
  - Parser/validador de review estruturado.
  - Geração de comentário PR.
  - Gates de acesso das rotas principais.
  - Fluxo de status por finding: admin altera, viewer não altera.

- **Primeiras ADRs**
  - Persistência atual em `data/db.json`.
  - Estratégia futura SQLite vs Postgres.
  - Política de acesso: login/viewer vs link secreto.

- **Histórico simples de status**
  - Registrar quando e por quem o status mudou.
  - Exibir atividade recente no review.
  - Apoiar acompanhamento sem virar comentários/discussão ainda.

- **Syntax highlight nas sugestões**
  - Melhorar leitura de sugestões longas.
  - Realce seguro sem build e fallback escapado para linguagem desconhecida.

- **Magic link ou convite por email**
  - Reduzir fricção de acesso para viewers.
  - Preservar a decisão de acesso controlado registrada em ADR.

- **Filtros por categoria e arquivo**
  - Ajudar reviews maiores a ficarem mais escaneáveis.
  - Reutilizar a estrutura de filtros existente junto com busca, severidade e status.

- **Preparar migração SQLite**
  - Desenhar schema inicial e migração idempotente do JSON.
  - Não executar migração ainda sem necessidade operacional clara.

- **Roadmap de débitos técnicos**
  - Definir direção monorepo com NestJS API e React/Vite web.
  - Priorizar boundaries, use cases e ports antes de reescrita de stack.

- **Use cases e ports para reviews e assignments**
  - Criação/edição de review e atribuição de viewers saíram do roteador HTTP.
  - `src/store.js` segue como adapter JSON, agora atrás de ports mínimos.

- **Use cases e ports para status por finding e magic links**
  - Alteração de status e fluxos de magic link saíram do roteador HTTP.
  - IDs de finding foram movidos para domínio puro, compartilhado pelo renderer e aplicação.

- **Use cases e ports para settings e jobs de IA**
  - Configurações de IA, validação/formatação e jobs assíncronos saíram do roteador HTTP.
  - `src/store.js` e `src/llm.js` seguem atrás de ports na infraestrutura atual.

- **Contratos HTTP JSON paralelos à UI atual**
  - `docs/infra/api-contracts.md` documenta sessão, reviews, assignments, viewers, magic links, settings e IA.
  - Handlers `/api/*` usam os use cases/ports existentes e mantêm a UI server-rendered ativa.
  - Teste de integração cobre fluxo admin/viewer pela API JSON.

- **Preparação incremental para monorepo**
  - ADR revisada contra o estado atual de boundaries e API JSON.
  - `docs/infra/monorepo-incremental-plan.md` define gates antes de criar `apps/*` ou `packages/*`.
  - Decisão atual: não criar workspace vazio; mover apenas pacote compartilhado real.

- **Envio de email para convites**
  - Reusa magic links existentes como payload do convite.
  - Exige `EMAIL_PROVIDER_URL` antes de mostrar envio no painel.
  - Mantém link manual como fallback quando o provedor falha.

- **Comentários por finding**
  - Permite conversa curta dentro do review sem voltar para comentários longos no PR.
  - Admins e viewers atribuídos podem comentar; usuários sem acesso recebem `403`.
  - Mantém comentários internos ao Apontiq nesta fase, sem sincronizar GitHub/GitLab.

- **Visões agregadas de acompanhamento**
  - Mostra resumo por status, severidade, categoria e arquivo no review estruturado.
  - Reusa `findings[]`, `findingStates`, `category` e `file` sem nova persistência.
  - Ajuda admin e viewers a enxergarem concentração de pendências antes de filtrar.

- **Preparação de internacionalização**
  - Adiciona `APP_LOCALE` com `pt-BR` padrão e `en` suportado.
  - Localiza convites por email e rótulos do comentário PR.
  - Mantém conteúdo do review no idioma enviado, sem tradução automática.

- **Sandbox Wasmer preparado**
  - Adiciona `/healthz`, `app.yaml`, `wasmer.toml` e `.wasmerignore`.
  - Cria app `apontiq-review-hub` e valida publicação de pacote.
  - Troca runtime para `wasmer/edgejs-quickjs` e confirma `/healthz` e `/login` com `200`
    na URL pública.
  - Aplica envs da `.env` por manifesto temporário, preenche `SESSION_SECRET` local e
    valida login admin remoto.

- **Plano Postgres para Wasmer**
  - Registra ADR e runbook para tirar o sandbox de `/tmp`.
  - Mantém SQLite como opção local/single-node, mas prioriza Postgres externo no Wasmer.
  - Define prompt do próximo `/goal` com smoke test, adapter, migração e validação remota.

- **Implementação Postgres local**
  - Adiciona `STORE_DRIVER=json|postgres` e `DATABASE_URL`.
  - Cria adapter Postgres, schema relacional, smoke test e migração JSON -> Postgres.
  - Adiciona gate `npm run wasmer:postgres:check-env` para validar secrets necessários
    sem imprimir valores.
  - Adiciona `npm run wasmer:postgres:manifest` como fallback gitignored para deploy
    quando secrets da Wasmer não funcionarem via CLI/dashboard.
  - Mantém JSON como fallback e deixa `npm test` verde.
  - Valida Postgres descartável local e `wasmer run --net` com `storage: "postgres"`.

## Recomendado Agora

1. **Validar Postgres real no sandbox Wasmer**
   - Criar banco gratuito externo e configurar `DATABASE_URL` como secret.
   - Rodar `npm run db:postgres:smoke` localmente com a connection string real.
   - Provar compatibilidade do driver em `wasmer run --net .` e app remoto.
   - Validar que um review criado no Wasmer sobrevive a redeploy.

## Próximo Bloco

2. **Validar fluxo funcional completo no sandbox Wasmer**
   - Criar viewer de teste e review descartável.
   - Enviar convite Resend para um email controlado e abrir magic link em janela anônima.
   - Configurar `app.apontiq.com` apenas depois do fluxo admin/viewer estar validado.

3. **Expandir internacionalização para UI completa**
   - Externalizar textos de `src/views.js` e `src/render-review.js`.
   - Definir estratégia futura de preferência por usuário/workspace.

4. **Extrair primeiro pacote compartilhado**
   - Executar só quando houver consumidor real fora de `src/`.
   - Começar por domínio puro conforme `docs/infra/monorepo-incremental-plan.md`.

5. **Reavaliar SQLite local/single-node**
   - Usar o schema e roteiro já documentados se houver host com disco persistente.
   - Não priorizar para Wasmer enquanto Postgres externo for o caminho operacional.

## Critérios Para Priorizar

- Ação reduz fricção no envio de reviews reais?
- Ação melhora confiança/segurança para compartilhar código?
- Ação prepara uma integração futura sem aumentar complexidade agora?
- Ação amplia uso por times fora do português sem atrasar o fluxo manual principal?
- Ação pode ser validada manualmente com um PR real?
