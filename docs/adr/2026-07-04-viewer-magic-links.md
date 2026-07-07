# ADR: Magic Links Controlados Para Viewers

- Status: Aceita
- Data: 2026-07-04

## Contexto

A política atual exige login e atribuição por viewer. Isso protege reviews de código, mas
o primeiro acesso com senha inicial é mais lento do que o necessário para times pequenos.
Queremos reduzir fricção sem transformar reviews em links públicos.

## Decisão

Adicionar magic links de uso único para viewers existentes. O link autentica o viewer e
cria a mesma sessão usada pelo login com senha. Ele não carrega permissão de review: depois
de autenticado, o viewer continua limitado por `assignments`.

Cada link tem token aleatório, hash persistido no store, expiração e possibilidade de
revogação antes do uso. O token cru só é exibido no momento da criação.

Revisão em 2026-07-05: o envio por email passou a existir como extensão opcional. Ele só
fica ativo com `EMAIL_PROVIDER_URL` configurado e usa um provider HTTP externo. A decisão
central permanece: o magic link autentica um viewer existente e não carrega permissão de
review.

## Alternativas Consideradas

- Link público direto para review: rejeitado porque expõe conteúdo sem identidade de
  viewer e dificulta revogação por pessoa.
- Magic link multiuso: rejeitado por aumentar risco se o link vazar.
- Envio de email na primeira fase: rejeitado inicialmente para manter a infraestrutura
  simples. Depois foi aceito com provider HTTP explícito e fallback manual.
- Criar viewer automaticamente pelo link: rejeitado porque manter viewer explícito preserva
  controle de acesso e atribuições.

## Consequências

- Positivas: menos fricção de acesso, mantém login/senha, mantém controle por viewer,
  permite envio por email quando configurado e usa o mesmo gate de autorização existente.
- Negativas: sem provider configurado, admin ainda precisa copiar/enviar manualmente;
  links usados precisam ser regenerados se o viewer perder o acesso.
- Riscos ou pontos de revisão: tratar token como segredo; revisar TTL, email e auditoria
  quando houver uso fora do ambiente local.

## Revisão

Reavaliar quando houver convites para usuários ainda inexistentes, organizações/workspaces,
fila/retry de email ou necessidade de trilha de auditoria de acessos.
