---
layout: home
title: Apontiq
titleTemplate: Code review that learns and closes the loop

hero:
  name: Apontiq
  text: Code review that learns and closes the loop.
  tagline: Reads your repository's code review history, predicts what reviewers will flag and tracks every PR finding until it has a decision.
  image:
    src: /mark.svg
    alt: The Apontiq mark, an "a" whose stem is a check mark
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: How it works
      link: /guide/how-it-works
    - theme: alt
      text: GitHub
      link: https://github.com/douglaskurotaki/apontiq

features:
  - title: Review history diagnosis
    details: The scan command measures how much of the review gets closed, what it is about and where each theme shows up, including the severe findings ignored at merge.
    link: /commands/scan
    linkText: apontiq scan
  - title: Predicted review
    details: Before you open the PR, the preflight command tells the agent which themes the diff's paths usually get, with examples and the team rules.
    link: /commands/preflight
    linkText: apontiq preflight
  - title: A decision for every finding
    details: The status command lists the PR's findings; resolve hands the pending ones to the agent; reply records the fix's SHA or the refusal in the thread.
    link: /commands/status
    linkText: status, resolve and reply
  - title: Closure on every PR
    details: The GitHub Action publishes the apontiq/fechamento (closure) commit status on every review, with no server and no API credits.
    link: /github-action
    linkText: GitHub Action
---

## Install

```bash
npm install -g apontiq
cd ~/code/my-repo
apontiq scan --out diagnosis.md
```

You need Node 24, `gh` logged in, and Claude Code (or Codex) logged in with your subscription. The step-by-step guide is in [Getting started](/guide/getting-started).

![Apontiq demo in the terminal: preflight, status, reply and status --post on a sample PR with made-up data](https://raw.githubusercontent.com/douglaskurotaki/apontiq/main/.github/assets/demo.gif)

The recording shows the output in Brazilian Portuguese; the CLI speaks English unless your locale is `pt*` (see [Language](/commands/#language)).
