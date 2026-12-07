# Apontiq

O Apontiq lê o histórico de code review de um repositório e acompanha cada achado até uma decisão, qualquer que seja o revisor: humano, agente local ou bot.

## Review

**Thread**:
Conversa ancorada numa linha do diff de um PR, formada por um comentário de abertura e pelas respostas.
_Avoid_: comentário, que pode ser tanto a abertura quanto a thread inteira

**Achado**:
O que uma thread aponta, tratado como algo que pede uma decisão. Cada thread de review é um achado.
_Avoid_: finding, apontamento, issue

**Revisor**:
Quem abriu a thread. Há três tipos: bot, colega e o próprio autor do PR.
_Avoid_: reviewer

**Self-review**:
Achado aberto pelo próprio autor do PR, em geral por um agente rodando na conta dele.

**Resposta**:
Qualquer comentário de uma thread depois da abertura.

## Classificação

**Tema**:
A preocupação principal de um achado, expressa como um slug da taxonomia.
_Avoid_: categoria, tipo

**Taxonomia**:
A lista versionada de temas. Quando a versão muda, as classificações antigas ficam obsoletas.

**Tema grave**:
Tema cujo achado não deveria chegar ao merge sem decisão.
_Avoid_: crítico, bloqueante

**Rótulo novo**:
Rótulo livre que o classificador sugere quando nenhum tema da taxonomia serve.

**Veredito**:
O que as respostas de uma thread decidem sobre o achado. Pode ser aceite, recusa, ambígua ou sem resposta.

**Classificador**:
Quem atribui tema e veredito a um achado.

## Fechamento

**Fechamento**:
O estado de um achado em relação a uma decisão.
_Avoid_: resolução, que se confunde com a flag "resolved" do GitHub

**Pendente**:
Achado de um PR aberto que ainda não tem decisão nem sinal de mudança.

**Corrigido**:
Achado cuja resposta cita um commit do PR ou diz que a correção foi feita.

**Recusado**:
Achado cuja resposta recusa ou adia a mudança, com motivo.

**Resolvido sem registro**:
Achado com a thread marcada como resolvida, mas sem resposta que traga a decisão.

**Alterado sem registro**:
Achado cuja linha mudou depois do comentário (thread desatualizada), sem resposta com decisão.

**Ignorado**:
Achado que chegou ao merge ainda pendente.

**Decisão registrada**:
Corrigido ou recusado: a própria thread diz o que foi feito.

**Duplicata**:
Achado do mesmo PR que aponta a mesma coisa que outro, em geral vindo de outro revisor.

## Previsão

**Prior por caminho**:
A fatia de um tema entre os achados de um diretório, comparada com a fatia do mesmo tema no repositório.

**Lift**:
Quantas vezes um tema é mais frequente num caminho do que no repositório todo.

**Review previsto**:
Os temas que os priors esperam para os caminhos tocados por um diff.

**Preflight**:
Entregar o review previsto ao agente do dev antes de o PR receber review.

**Brief**:
Texto que o Apontiq gera para o agente do dev executar.
_Avoid_: prompt

**Regra do time**:
Instrução escrita no CLAUDE.md, no AGENTS.md ou numa skill do repositório.

## Diagnóstico

**Scan**:
Leitura dos PRs mergeados de uma janela de tempo para produzir o diagnóstico.

**Diagnóstico**:
O relatório do scan: fechamento, achados graves ignorados, temas e priors por caminho.
