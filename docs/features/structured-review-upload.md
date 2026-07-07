# Feature: Upload de Review Estruturado

## Problema

Quando uma IA gera um review em `.md` ou `.json`, o admin precisa abrir o arquivo,
copiar o conteúdo e colar no textarea do Apontiq. Esse passo é repetitivo e aumenta a
chance de colar conteúdo incompleto.

## Objetivo

Permitir que o admin selecione um arquivo `.md`, `.markdown` ou `.json` no formulário de
review estruturado. O conteúdo deve preencher o textarea no browser, para revisão antes
de salvar, usando a validação existente do app.

## Escopo

- Incluído: controle de upload no formulário estruturado, leitura via browser,
  preenchimento do textarea e aviso para tipos não suportados.
- Fora de escopo: upload para o servidor, armazenamento de arquivos, drag-and-drop,
  múltiplos arquivos e mudança no contrato do review.

## Fluxo

1. Admin abre `Novo review` ou `Editar review`.
2. Admin escolhe um arquivo `.md`, `.markdown` ou `.json`.
3. Sistema lê o arquivo localmente no browser e preenche o textarea.
4. Admin revisa, ajusta se necessário, atribui viewers e salva.
5. Validação e criação seguem o fluxo já existente.

## Interface e Dados

- Tela afetada: formulário de review estruturado.
- Tipos aceitos: `.md`, `.markdown`, `.json`.
- Dados novos no servidor: nenhum.
- Mensagens: sucesso ao carregar arquivo, aviso para tipo não suportado e erro de leitura.

## Critérios de Aceite

- [x] Arquivo `.md` preenche o textarea.
- [x] Arquivo `.markdown` preenche o textarea.
- [x] Arquivo `.json` preenche o textarea.
- [x] Arquivo com extensão não suportada é recusado com aviso visível.
- [x] O textarea e o botão `Copiar prompt para IA` continuam disponíveis.
- [x] A validação existente continua sendo usada ao salvar.
- [x] README e documentação embutida foram atualizados.

## Notas Técnicas

Usar `FileReader` no browser. Não adicionar endpoint, parser novo ou dependência. A
feature deve funcionar antes do submit; o servidor continua recebendo apenas o campo
`source`.
