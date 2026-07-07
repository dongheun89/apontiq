# Guia: Domínio e Resend

Este guia leva do zero até o envio de convites por email no app. Ele assume o nome
preferido **Apontiq** e o domínio `apontiq.com`.

## Estado Atual

- `apontiq.com` foi registrado.
- DNS está no Cloudflare.
- Resend foi conectado ao domínio `apontiq.com` na região São Paulo (`sa-east-1`).
- DKIM já aparece como verificado; o domínio pode ficar `Partially Verified` enquanto MX
  e SPF/Return-Path de `send.apontiq.com` propagam.

## 1. Comprar o Domínio

1. Acesse um registrador de domínio com editor DNS simples.
2. Busque `apontiq.com`.
3. Se estiver disponível, compre por pelo menos 1 ano.
4. Ative renovação automática e autenticação em dois fatores na conta do registrador.
5. Se o orçamento permitir, compre também `apontiq.dev` e `apontiq.com.br`.
6. Não compre extras obrigatórios de email/hospedagem nesta fase; o Resend cuidará do
   envio transacional.

Antes de uso comercial, faça também uma checagem de marca no INPI e buscas públicas.

## 2. Escolher Onde o DNS Será Gerenciado

Você pode usar o DNS do próprio registrador. Se preferir Cloudflare, Vercel ou outro DNS,
troque os nameservers no registrador e espere a propagação.

Para esta fase, mantenha simples:

- `apontiq.com`: domínio institucional futuro.
- `app.apontiq.com`: app público de teste na Wasmer; só aponte depois de configurar
  secrets e confirmar `/healthz` e login admin.
- `send.apontiq.com`: Return-Path/bounces usado pelo Resend.

O app local ainda pode rodar em `localhost`; domínio público só será necessário para links
que colegas consigam abrir fora da sua máquina.

As recomendações do Cloudflare para adicionar registros `A`, `AAAA` ou `CNAME` em
`apontiq.com` e `www.apontiq.com` são sobre site/app, não sobre email. Elas podem esperar
até você escolher onde hospedar a aplicação ou uma landing page.

## 3. Adicionar o Domínio no Resend

1. Crie ou acesse sua conta no Resend.
2. Vá em **Domains**.
3. Clique em **Add Domain**.
4. Informe `apontiq.com`.
5. Escolha a região mais próxima da maioria dos destinatários.
6. Mantenha o Return-Path padrão, salvo se houver motivo operacional para customizar.
7. Abra a aba **Records** e copie os registros DNS gerados.

Na configuração atual, o Resend usa `apontiq.com` como domínio verificado e
`send.apontiq.com` como Return-Path. Os registros gerados geralmente incluem TXT/MX para
SPF/Return-Path e TXT para DKIM, mas copie sempre exatamente o que aparecer no painel.

## 4. Criar os Registros DNS

No editor DNS do seu domínio, adicione todos os registros que o Resend mostrar.

Regras práticas:

- Se o DNS pedir **Name**, **Host** ou **Nome**, use a parte relativa ao domínio.
  Exemplo: se o Resend mostrar `resend._domainkey.apontiq.com`, muitos provedores esperam
  apenas `resend._domainkey`.
- Se o DNS pedir **Value**, **Content** ou **Valor**, cole o valor completo gerado pelo
  Resend.
- Para MX, respeite prioridade, host e região exatamente como aparecem no Resend.
- Em Cloudflare, deixe registros de email como DNS only; TXT/MX não usam proxy.

Depois, volte ao Resend e clique em **Verify DNS Records**. Pode verificar em minutos,
mas propagação de DNS pode levar até 72 horas.

## 5. Adicionar DMARC

Quando SPF e DKIM estiverem passando, adicione DMARC para o domínio raiz:

```txt
Name: _dmarc
Type: TXT
Value: v=DMARC1; p=none;
```

Se você tiver uma caixa ou alias capaz de receber relatórios, prefira:

```txt
Name: _dmarc
Type: TXT
Value: v=DMARC1; p=none; rua=mailto:dmarc@apontiq.com;
```

Comece com `p=none`. Só avance para `quarantine` ou `reject` depois de confirmar que os
emails reais chegam e mostram DMARC como `pass` nos headers.

## 6. Criar API Key no Resend

1. Vá em **API Keys** no Resend.
2. Crie uma chave para o ambiente local ou produção.
3. Se houver opção de escopo, restrinja para envio de emails e ao domínio de envio.
4. Copie a chave uma vez e guarde em `.env`; nunca comite esse valor.

## 7. Configurar o App

No `.env` local:

```env
EMAIL_PROVIDER_URL=https://api.resend.com/emails
EMAIL_PROVIDER_TOKEN=re_xxxxxxxxxxxxxxxxx
EMAIL_FROM="Apontiq <reviews@apontiq.com>"
APP_LOCALE=pt-BR
EMAIL_SUBJECT=
```

Reinicie o servidor:

```bash
npm start
```

Com `EMAIL_PROVIDER_URL` configurada, o painel passa a mostrar **Enviar convite** para
viewers. O app cria um magic link, chama o Resend via HTTP e mostra o link como fallback.

## 8. Testar Ponta a Ponta

1. Rode o app localmente.
2. Entre como admin.
3. Crie um viewer com um email seu.
4. Clique em **Enviar convite**.
5. Confira no Resend se o envio aparece em **Logs**.
6. Abra o email recebido e valide se o link funciona.

Importante: se o app estiver em `localhost`, o link enviado também pode apontar para
`localhost`, que só abre na sua máquina. Para testar com outra pessoa, exponha o app com
um túnel ou deploy e acesse o painel usando essa URL pública antes de enviar o convite.

## Troubleshooting

- **Resend não verifica o domínio:** confira se os registros foram adicionados no host
  correto, sem duplicar o domínio no campo Name.
- **Erro de região/MX:** o valor MX precisa bater com a região escolhida no domínio do
  Resend.
- **Status `Partially Verified`:** aguarde propagação e clique em **Restart** ou
  **Verify DNS Records** novamente no Resend; se DKIM estiver verificado, confira os
  registros MX/TXT de `send.apontiq.com`.
- **Email não envia:** confirme `EMAIL_PROVIDER_URL`, token, remetente e domínio
  verificado.
- **Email cai em spam:** teste SPF, DKIM e DMARC; evite mandar muitos convites antes de
  reputação mínima.
- **Link não abre para colega:** o app precisa estar acessível por URL pública no momento
  em que o convite é gerado.

## Referências

- Resend: adicionar domínio e DNS: https://resend.com/docs/add-a-domain
- Resend: DMARC: https://resend.com/docs/dashboard/domains/dmarc
- Resend: API de envio: https://resend.com/docs/api-reference/emails/send-email
