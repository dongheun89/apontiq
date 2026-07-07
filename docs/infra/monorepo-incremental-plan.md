# Plano Incremental de Monorepo

Este plano prepara a direção `apps/api`, `apps/web` e `packages/*` sem mover arquivos
antes de haver ganho real. O estado atual já tem boundaries em `src/application`,
`src/domain`, `src/infrastructure` e contratos JSON em `/api/*`.

## Decisão Atual

Não criar `apps/` nem `packages/` agora. O próximo movimento estrutural deve ser feito
somente quando um pacote compartilhado real reduzir acoplamento entre API e futuro web.
Até lá, `src/` continua sendo o runtime único e `npm test` na raiz segue como gate.

## Gates Para Criar Workspace

Criar `package.json` com `workspaces` apenas quando todos os itens forem verdadeiros:

- Existe pelo menos um pacote que será importado por mais de um app ou camada.
- O pacote não importa HTTP, HTML, store JSON, config de ambiente, NestJS ou React.
- `npm test` na raiz continua executando testes de todos os pacotes/apps.
- O movimento reduz dependência real, não apenas reorganiza pastas.

## Sequência Recomendada

1. **Pacote candidato: `packages/domain`**
   - Mover primeiro regras puras como IDs de findings, enums/status e validação que não
     dependem de Node HTTP.
   - Manter renderização HTML e handlers fora do pacote.

2. **Pacote candidato: `packages/application`**
   - Mover use cases depois que ports estiverem explícitos e testados.
   - Use cases não devem importar `store.js`, `views.js`, `server.js`, `api-json.js` ou
     bibliotecas de framework.

3. **`apps/api`**
   - Só criar após a API JSON atual estabilizar como contrato.
   - Começar com adapter Node stdlib ou NestJS mínimo chamando os mesmos use cases.
   - Controllers devem apenas validar entrada, chamar use case e formatar resposta.

4. **`apps/web`**
   - Só criar depois que os fluxos necessários estiverem disponíveis em `/api/*`.
   - Começar pelo painel admin e viewer home; manter iframe de review legado isolado.

## O Que Não Fazer Agora

- Não criar workspace vazio.
- Não mover `src/server.js`, `src/views.js` ou `src/render-review.js` para `apps/` sem
  uma etapa de paridade testada.
- Não introduzir NestJS, React/Vite ou TypeScript apenas pela estrutura.
- Não duplicar contratos entre README, docs internas e API sem atualizar
  `docs/infra/api-contracts.md`.

## Gates de Validação

- `npm test` deve continuar verde na raiz.
- Testes de API JSON devem cobrir o fluxo admin/viewer antes de qualquer migração de app.
- Toda mudança estrutural deve atualizar `README.md`, este plano e, se afetar a
  experiência dentro do app, `src/views.js` (`docsPage`).
