# Feature: Tela de Sucesso Pós-Criação

## Problema

Depois de criar um review, o admin volta direto para o painel e precisa localizar o item
recém-criado para abrir, copiar o comentário do PR ou confirmar quem recebeu acesso. Isso
quebra o fluxo principal de entrega.

## Objetivo

Após criar um review com sucesso, mostrar uma tela focada no próximo passo: compartilhar o
review. A tela deve expor o link do review, um botão para copiar o comentário curto do PR,
um botão para abrir o review e um resumo dos viewers atribuídos.

## Escopo

- Incluído: rota de sucesso para admins, redirecionamento pós-criação, cópia do link,
  cópia do comentário PR e listagem de viewers atribuídos.
- Fora de escopo: mudar o fluxo de edição, postar automaticamente no GitHub/GitLab,
  alterar permissões ou criar links públicos.

## Fluxo

1. Admin preenche o formulário de novo review.
2. Sistema valida, cria o review e salva as atribuições.
3. Sistema redireciona para a tela de sucesso do review.
4. Admin copia o comentário para o PR ou abre o review completo.
5. Admin confere os viewers atribuídos e volta ao painel se quiser.

## Interface e Dados

- Rota nova: `GET /admin/reviews/:id/success`.
- Acesso: apenas admin.
- Dados exibidos: título, subtítulo, URL absoluta do review, formato, quantidade de
  findings quando estruturado e viewers atribuídos.
- Ações: `Copiar link`, `Comentário PR`, `Abrir review`, `Voltar ao painel`.

## Critérios de Aceite

- [x] Criar review redireciona para a tela de sucesso.
- [x] Tela mostra link absoluto do review.
- [x] Botão `Comentário PR` copia o mesmo Markdown de `/reviews/:id/pr-comment`.
- [x] Botão `Abrir review` abre `/reviews/:id`.
- [x] Viewers atribuídos aparecem corretamente para zero, um ou vários viewers.
- [x] README e documentação embutida foram atualizados.

## Notas Técnicas

Normalizar `viewers[]` como array no servidor, porque formulário com um único checkbox
selecionado chega como string. A tela não exige ADR; ela reaproveita o modelo atual de
reviews, assignments e rota de comentário PR.
