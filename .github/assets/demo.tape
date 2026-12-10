# Demo GIF of the README: the PR cycle of the real CLI on invented data.
# Regenerate from the repository root: vhs .github/assets/demo.tape
#
# Needs Node 24, git and VHS (https://github.com/charmbracelet/vhs); no GitHub
# token, no Claude or Codex login, no network. .github/assets/demo/setup.ts
# builds a throwaway clone of the invented acme/api in the temp dir and seeds
# the Apontiq cache; .github/assets/demo/apontiq.ts runs src/ with a fake
# GitHub transport (the PR #42 of .github/assets/demo/data.ts).

Output .github/assets/demo.gif

Set Shell bash
Set FontFamily "MesloLGS NF, JetBrains Mono, Menlo, DejaVu Sans Mono, monospace"
Set FontSize 16
Set Width 1200
Set Height 920
Set Padding 24
Set Framerate 24
Set TypingSpeed 40ms
Set WaitPattern /\$ *$/
Set WaitTimeout 30s
Set Theme { "name": "Apontiq", "background": "#0B1020", "foreground": "#E8E6FF", "cursor": "#8B7CFF", "selection": "#2A2F55", "black": "#1C2340", "brightBlack": "#5B6185", "red": "#F87171", "brightRed": "#FCA5A5", "green": "#34D399", "brightGreen": "#6EE7B7", "yellow": "#FBBF24", "brightYellow": "#FCD34D", "blue": "#8B7CFF", "brightBlue": "#A99DFF", "magenta": "#8B7CFF", "brightMagenta": "#B4A9FF", "cyan": "#67E8F9", "brightCyan": "#A5F3FC", "white": "#E8E6FF", "brightWhite": "#FFFFFF" }

Hide
# /opt/homebrew/bin first: on some Macs the node of nvm is a broken stub in non-interactive shells.
# APONTIQ_LANG pins the language of the GIF, whatever the recorder's locale: it shows the pt-BR output.
Type `export PATH="/opt/homebrew/bin:$PATH" DEMO="$PWD/.github/assets/demo" BASH_SILENCE_DEPRECATION_WARNING=1 APONTIQ_LANG=pt-BR`
Enter
Type `apontiq() { node --disable-warning=ExperimentalWarning "$DEMO/apontiq.ts" "$@"; }`
Enter
Type `cd "$(node --disable-warning=ExperimentalWarning "$DEMO/setup.ts")" && PS1='\[\e[35m\]$\[\e[0m\] ' && clear`
Enter
Wait
Show

# 1. Before opening the PR: the review the history predicts for the diff.
Sleep 800ms
Type "apontiq preflight"
Sleep 400ms
Enter
Wait
Sleep 7s

Hide
Type "clear"
Enter
Wait
Show

# 2. After the review: the findings of the branch's PR, pending first.
Sleep 500ms
Type "apontiq status"
Sleep 400ms
Enter
Wait
Sleep 6s

Hide
Type "clear"
Enter
Wait
Show

# 3. Record the fix in the thread of the GRAVE finding (id from the status, SHA of the branch head).
Sleep 500ms
Type "apontiq reply a-c925f68 --sha 95b8e3a --dry-run"
Sleep 400ms
Enter
Wait
Sleep 3s

# 4. The commit status apontiq/fechamento that would be published on the PR head.
Type "apontiq status --post --dry-run"
Sleep 400ms
Enter
Wait
Sleep 5s
