# Fechamento: sinal mecânico vence o veredito do classificador

Substituído em parte pelo [ADR-0008](0008-sha-so-fecha-pelo-autor.md): o passo 1 só vale para respostas do autor do PR ou do autor do commit citado.

O estado de um achado segue esta ordem:
1. uma resposta que cita um SHA de commit do PR significa corrigido, qualquer que seja o veredito;
2. o veredito do classificador decide as respostas sem SHA (aceite → corrigido, recusa → recusado);
3. sem decisão, valem as flags da thread: resolvida → resolvido sem registro; desatualizada → alterado sem registro;
4. o resto fica pendente, ou ignorado depois do merge.

O sinal mecânico é verificável e barato. O LLM só entra onde o texto é ambíguo, e o resultado continua reproduzível quando o classificador muda.
