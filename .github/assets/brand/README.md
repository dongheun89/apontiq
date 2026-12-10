# Identidade visual do Apontiq

O símbolo é um "a" minúsculo: o anel violeta é o bojo, e a haste é a perna longa de um check verde. O apontamento de review que chega a uma decisão.

| Arquivo | Uso |
|---|---|
| `mark.svg` | Só o símbolo, com cores que passam de 3:1 de contraste no tema claro e no escuro do GitHub. Favicon, avatar |
| `mark-mono.svg` | Símbolo em uma cor (`currentColor`): preto como `<img>`, a cor do texto quando embutido no HTML |
| `logo-light.svg` | Símbolo + nome, horizontal, para fundo claro |
| `logo-dark.svg` | Símbolo + nome, horizontal, para fundo escuro |
| `banner-light.svg`, `banner-dark.svg` | Topo do `README.md`, em inglês, com fundo próprio, um para cada tema (`<picture>` com `prefers-color-scheme`) |
| `banner-light.pt-BR.svg`, `banner-dark.pt-BR.svg` | O mesmo banner em pt-BR, no topo do `README.pt-BR.md` |
| `social-preview.png` | Prévia de link, 1280×640, em inglês: a do repositório (Settings > Social preview) e a das páginas em inglês do site. `social-preview.svg` é a fonte |
| `social-preview.pt-BR.png` | A prévia em pt-BR, das páginas em `/pt-BR/` do site. `social-preview.pt-BR.svg` é a fonte |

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

O símbolo é desenhado num grid de 64 unidades e continua legível em 16 px.

## Gerar o texto e o PNG

A frase e o subtítulo usam a Manrope variável ([`Manrope[wght].ttf`](https://github.com/google/fonts/tree/main/ofl/manrope)). O `text-path.py` imprime uma linha de texto como um `<path>` centrado em x, com a linha de base em y. Ele precisa do `fonttools` e do `uharfbuzz`:

```bash
python3 -m venv /tmp/brand && /tmp/brand/bin/pip install fonttools uharfbuzz
/tmp/brand/bin/python text-path.py 'Manrope[wght].ttf' 600 34 640 196 '#4B5372' 'Code review that learns and closes the loop.'
```

| Linha | Peso | Tamanho | Centro x | Base y | Cor |
|---|---|---|---|---|---|
| Frase do banner | 600 | 34 | 640 | 196 | `#4B5372` no claro, `#B9B5E6` no escuro |
| Frase da prévia social | 600 | 48 | 640 | 370 | `#EDEBFF` |
| Subtítulo da prévia social | 500 | 24 | 640 | 418 | `#9AA3C7` |

Troque o `<path>` da linha no SVG pela saída do script e, na mesma língua, o `<title>` e o `aria-label`. Com esses parâmetros, o script reproduz pixel a pixel as linhas em pt-BR dos banners e da prévia social.

Para gerar o PNG da prévia social e levar as cópias para o site:

```bash
rsvg-convert -w 1280 -h 640 social-preview.svg -o social-preview.png
rsvg-convert -w 1280 -h 640 social-preview.pt-BR.svg -o social-preview.pt-BR.png
cp social-preview.png social-preview.pt-BR.png ../../../site/public/
```
