---
layout: home
title: Apontiq
titleTemplate: O review que aprende e fecha

hero:
  name: Apontiq
  text: O review que aprende e fecha.
  tagline: Lê o histórico de code review do seu repositório, prevê o que os revisores vão apontar e acompanha cada apontamento do PR até ter uma decisão.
  image:
    src: /mark.svg
    alt: Símbolo do Apontiq, um "a" cuja haste é um check
  actions:
    - theme: brand
      text: Começar
      link: /pt-BR/guia/comecar
    - theme: alt
      text: Como funciona
      link: /pt-BR/guia/como-funciona
    - theme: alt
      text: GitHub
      link: https://github.com/douglaskurotaki/apontiq

features:
  - title: Diagnóstico do histórico
    details: O scan mede quanto do review fecha, sobre o que ele é e onde cada tema aparece, inclusive os achados graves ignorados no merge.
    link: /pt-BR/comandos/scan
    linkText: apontiq scan
  - title: Review previsto
    details: Antes de abrir o PR, o preflight diz ao agente que temas os caminhos do diff costumam receber, com exemplos e as regras do time.
    link: /pt-BR/comandos/preflight
    linkText: apontiq preflight
  - title: Cada apontamento com decisão
    details: O status lista os achados do PR; o resolve entrega os pendentes ao agente; o reply registra o SHA da correção ou a recusa na thread.
    link: /pt-BR/comandos/status
    linkText: status, resolve e reply
  - title: Fechamento em cada PR
    details: A GitHub Action publica o commit status apontiq/fechamento a cada review, sem servidor e sem crédito de API.
    link: /pt-BR/github-action
    linkText: GitHub Action
---

## Instale

```bash
npm install -g apontiq
cd ~/codigo/meu-repo
apontiq scan --out diagnostico.md
```

Precisa de Node 24, do `gh` logado e do Claude Code (ou do Codex) logado com a sua assinatura. O passo a passo está em [Começar](/pt-BR/guia/comecar).

![Demonstração do Apontiq no terminal: preflight, status, reply e status --post num PR de exemplo com dados inventados](https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/demo.gif)
