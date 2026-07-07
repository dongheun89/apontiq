# ADR: Controlar Acesso por Login e Atribuição

- Status: Aceita
- Data: 2026-07-04

## Contexto

Reviews podem conter código, contexto de produto e achados de segurança. O objetivo
inicial é compartilhar com colegas específicos, não publicar links abertos. Ao mesmo
tempo, o fluxo precisa continuar simples para times pequenos.

## Decisão

Manter acesso por login com papéis simples: `admin` e `viewer`. Admin vê todos os reviews;
viewer só vê reviews explicitamente atribuídos em `assignments`. As rotas de leitura
(`/reviews/:id`, `/reviews/:id/raw`, `/reviews/:id/pr-comment`) devem aplicar o mesmo gate.
Rotas de mutação continuam exigindo CSRF e permissões adequadas.

Links públicos não serão o padrão nesta fase. Magic links para viewers podem existir como
capacidade explícita, revogável, expirada e registrada em ADR própria; eles autenticam o
viewer, mas não concedem acesso fora de `assignments`.

## Alternativas Consideradas

- Link secreto sem login: reduz fricção de leitura, mas aumenta risco de vazamento e
  dificulta revogação por pessoa.
- Link público: inadequado para reviews que podem expor código ou vulnerabilidades.
- SSO/Magic link agora: melhora UX, mas aumenta complexidade antes de validar o fluxo
  principal.

## Consequências

- Positivas: controle claro por pessoa, revogação simples removendo atribuições, menor
  risco de exposição acidental e base compatível com auditoria futura.
- Negativas: exige cadastro de viewers e senha inicial, criando fricção no primeiro uso.
- Riscos ou pontos de revisão: senhas manuais não escalam bem; avaliar magic link ou SSO
  quando houver uso recorrente por mais pessoas.

## Revisão

Reavaliar antes de adicionar compartilhamento externo, convites por email, SSO,
organizações/workspaces ou publicação automática de links em PRs. Magic links controlados
foram tratados em `2026-07-04-viewer-magic-links.md`.
