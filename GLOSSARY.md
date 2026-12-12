# Apontiq

O Apontiq lê o histórico de code review de um repositório e acompanha cada achado até uma decisão, qualquer que seja o revisor: humano, agente local ou bot.

## Review

**Thread**:
Conversa ancorada numa linha do diff de um PR, formada por um comentário de abertura e pelas respostas.
_Avoid_: comentário, que pode ser tanto a abertura quanto a thread inteira

**Achado**:
O que uma thread aponta, tratado como algo que pede uma decisão. Em geral, uma thread é um achado; as duplicatas de um PR apontam o mesmo achado, então um grupo de duplicatas é um achado só, no estado do grupo. As contagens do `status` são de achados; quando contam threads, dizem "threads".
_Avoid_: finding, apontamento, issue

**Id do achado**:
O que se digita no `apontiq reply`: `a-` mais 7 caracteres hexadecimais derivados da thread (`a-f750f21`). Cada thread tem o seu, inclusive as duplicatas. O prefixo existe para o id nunca se confundir com um SHA de commit.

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
Achado com uma resposta do autor do PR ou do autor do commit que cita um commit do PR, ou com uma resposta que o classificador lê como correção feita. Uma resposta com SHA de outra pessoa (o revisor, um bot) não fecha sozinha: conta como qualquer resposta sem SHA (ADR-0008).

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

**Decidido**:
Achado que já não pede decisão: corrigido, recusado, resolvido sem registro ou alterado sem registro. Todo achado é pendente (ignorado, depois do merge) ou decidido.
_Avoid_: com decisão ou sinal, fechado

**Duplicata**:
Thread do mesmo PR que aponta a mesma coisa que outra, em geral vinda de outro revisor. As duplicatas formam um grupo, liderado pela thread mais antiga, e o grupo conta como um achado.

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
Instrução escrita no CLAUDE.md, no AGENTS.md, numa skill ou numa regra por área (`.claude/rules/`) do repositório.

## Diagnóstico

**Scan**:
Leitura dos PRs mergeados de uma janela de tempo para produzir o diagnóstico.

**Diagnóstico**:
O relatório do scan: fechamento, achados graves ignorados, Placar dos revisores, temas e priors por caminho.

**Placar dos revisores**:
Seção do diagnóstico que mostra o quanto cada revisor é ouvido: o fechamento dos achados que ele abriu, com o resolvido sem registro separado entre linha alterada e sem mudança. Cada bot tem uma linha, pelo login; as pessoas ficam em dois grupos, colegas e autor do PR, sem nome. Resposta de bot, do próprio revisor ou de outro, não conta como resposta de ninguém, nem no veredito: o placar lê o veredito só sobre as respostas de pessoas. Com classificador, mostra também a repetição: a fatia dos achados de um revisor que são duplicata de um achado aberto antes por outro revisor no mesmo PR, e a dos que nenhum outro revisor apontou. Para a repetição, cada bot e cada pessoa é um revisor, pelo login, mesmo com as pessoas agrupadas.
_Avoid_: ranking, avaliação de revisor
