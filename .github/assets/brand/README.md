# Identidade visual do Apontiq

O símbolo é um "a" minúsculo: o anel violeta é o bojo, e a haste é a perna longa de um check verde. O apontamento de review que chega a uma decisão.

| Arquivo | Uso |
|---|---|
| `mark.svg` | Só o símbolo, com cores que passam de 3:1 de contraste no tema claro e no escuro do GitHub. Favicon, avatar |
| `mark-mono.svg` | Símbolo em uma cor (`currentColor`): preto como `<img>`, a cor do texto quando embutido no HTML |
| `logo-light.svg` | Símbolo + nome, horizontal, para fundo claro |
| `logo-dark.svg` | Símbolo + nome, horizontal, para fundo escuro |
| `banner-light.svg`, `banner-dark.svg` | Topo do README, com fundo próprio, um para cada tema (`<picture>` com `prefers-color-scheme`) |
| `social-preview.png` | Prévia de link do GitHub, 1280×640. `social-preview.svg` é a fonte |

## Cores

| | Tema escuro | Tema claro | Os dois temas |
|---|---|---|---|
| Violeta | `#8B7CFF` | `#6E5CF0` | `#7C6CF6` |
| Verde | `#34D399` | `#059669` | `#10A37F` |
| Texto | `#EDEBFF` | `#0B1020` | — |
| Fundo | `#0B1020` | `#F6F5FF` | — |

No tema claro, o violeta e o verde escurecem para manter o contraste sobre o branco (`#34D399` dá 1,9:1).

## Tipografia

O nome usa [Manrope](https://github.com/googlefonts/manrope) ExtraBold, e os comandos do banner usam [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), as duas sob a SIL Open Font License 1.1. O texto está convertido em paths nos SVGs, então o desenho não depende da fonte instalada em quem vê, e as fontes não são distribuídas aqui.

O símbolo é desenhado num grid de 64 unidades e continua legível em 16 px. Para gerar o PNG da prévia social: `rsvg-convert -w 1280 -h 640 social-preview.svg -o social-preview.png`.
