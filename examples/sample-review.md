---
title: "PR #482 — Cadastro de assinaturas"
repo: acme/billing
pr: 482
author: Claude
verdict: request_changes
---

Revisão do fluxo de criação de assinaturas. No geral está bem encaminhado, mas há
**um problema de correção** que precisa ser resolvido antes do merge e duas melhorias.

## high · correctness · N+1 ao listar assinaturas com o plano
file: app/controllers/subscriptions_controller.rb:18-24

O `index` carrega as assinaturas e depois acessa `subscription.plan.name` na view,
disparando **uma query por linha**. Em contas com muitas assinaturas isso derruba o tempo de resposta.

Prefira pré-carregar a associação:

```suggestion ruby
- @subscriptions = current_account.subscriptions.order(created_at: :desc)
+ @subscriptions = current_account.subscriptions.includes(:plan).order(created_at: :desc)
```

## medium · security · Parâmetro de preço vindo do cliente
file: app/services/create_subscription.rb:31

O valor cobrado usa `params[:amount_cents]` direto. Um cliente malicioso pode enviar
`amount_cents=1`. O preço deve vir **sempre** do plano no servidor, nunca do request.

```suggestion ruby
amount_cents: plan.amount_cents
```

## low · style · Método longo demais em CreateSubscription#call
O método `call` tem ~40 linhas e mistura validação, cobrança e notificação.
Vale extrair a parte de cobrança para um objeto próprio quando sobrar tempo — não bloqueia o merge.
