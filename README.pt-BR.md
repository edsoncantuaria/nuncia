<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Logotipo do Nuncia" width="160">

# Nuncia

**Webhooks assinados, repetidos e registrados.**

Cada tentativa, assinatura e repetição guardadas — para _mostrar_ o que chegou, o que falhou e quando sai a próxima, em vez de caçar linha em log.

Para desenvolvedores e agências pequenas que precisam provar entrega ao cliente.

[Começo rápido](#começo-rápido) · [O que é](#o-que-é) · [Instalar](#instalar) · [Testes](#como-testar) · [Licença](#licença)

[English](README.md) · Português · [Español](README.es.md)

![CI](https://github.com/edsoncantuaria/nuncia/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> Este repositório é um produto para **auto-hospedagem**, não um serviço hospedado. Ele chama o Mercado Pago, o Stripe e a WhatsApp Cloud API com as **suas** credenciais; nenhuma parceria ou certificação está implícita. Sem a credencial, o recurso que depende dela recusa com erro explícito.

## O que é

O Nuncia recebe eventos do seu sistema por uma API de publicação pequena, assina cada entrega seguindo o padrão [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`) e mantém **cada tentativa registrada**: o log de entregas lista cada uma com código de status, latência e assinatura, a próxima repetição fica agendada (e uma pessoa pode remarcá-la ou cancelá-la), e uma grade de tempo mostra as mesmas entregas desenhadas contra o tempo real.

O trabalho que ele resolve é a conversa "o seu sistema recebeu?": abrir a tentativa, mostrar a requisição assinada e a resposta recebida, reentregar com o mesmo `webhook-id` e entregar ao cliente um **link de comprovante público** com validade.

### O que não é

- Não é SaaS: você hospeda o seu Worker; nenhuma conta sai para fora do seu D1.
- Não é gateway: entrega apenas POST HTTP e guarda só o necessário para assinar e reentregar.
- Não é integração certificada: Mercado Pago, Stripe e WhatsApp usam as APIs públicas dos provedores; Pix e e-mail aceitam requisições assinadas no formato Standard Webhooks; Google Sheets e n8n são destinos de saída.
- A cobrança é opcional: sem provedor e preço configurados não há limite de plano nem checkout.

## Começo rápido

```bash
npm ci
cp .dev.vars.example .dev.vars   # defina DATA_KEY (12+ caracteres) e APP_URL=http://127.0.0.1:8787
npm run db:migrate:local
npm run dev                      # http://127.0.0.1:8787, cadastre-se no primeiro uso
```

Opcional, explícito e só local: `npm run seed:demo` preenche um espaço de exemplo e imprime uma senha aleatória uma única vez (ou usa `SEED_PASSWORD`).

Envie o primeiro evento:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $NUNCIA_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Resposta esperada: `{"messages":[{"id":"msg_…","duplicate":false}]}` com `202 Accepted` — e a tentativa aparece no log de entregas, assinada, em menos de um minuto.

### Catálogo do ecossistema, envelope v1 e modo duplo

O Nuncia funciona em dois modos:

- **Modo standalone** — produto completo por conta própria (sessão no navegador, horário/timetable, destinos, conectores, comprovantes públicos, papéis, auditoria e cobrança), com webhooks genéricos `{type, data, idempotencyKey?}` entregues como `{type, timestamp, data}`.
- **Modo acoplado (ecossistema)** — roteia o catálogo v1 de 18 eventos com validação de envelope, modelos de destino justificados e API de módulo escopada para que uma casca (como o Ostiva) liste, inspecione, reenvie e cancele entregas do ecossistema sem exigir login separado no Nuncia.

Eventos do catálogo de 18 tipos do ecossistema (`lead.criado`, `lead.ganho`, `lead.perdido`, `conversa.transferida`, `conversa.resolvida`, `proposta.enviada`, `proposta.aceita`, `proposta.recusada`, `cobranca.criada`, `cobranca.paga`, `cobranca.vencida`, `pedido.criado`, `pedido.cancelado`, `tarefa.concluida`, `fatura.emitida`, `fatura.paga`, `reserva.criada`, `reserva.cancelada`) exigem o envelope v1 completo em `POST /v1/events` (`id`, `type`, `version: 1`, `occurred_at`, `source`, `environment`, `tenant_ref`, `idempotency_key`, `data`, além dos opcionais `correlation_id`, `causation_id`, `links.status_callback`) e são entregues com o envelope completo como corpo assinado. Eventos fora do catálogo continuam aceitos no formato genérico `{type, data, idempotencyKey?}` e são entregues como `{type, timestamp, data}`. Contrato público: `GET /.well-known/ecossistema.json`.

**Modelos de destino (somente com fluxo real):**

| Modelo   | Fluxo real entre produtos                              | Eventos assinados                                                       |
| -------- | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `ostiva` | Fecha `lead.ganho` e recebe retornos no fio do negócio | `proposta.aceita`, `cobranca.paga`, `pedido.criado`, `tarefa.concluida` |
| `tovena` | Qualifica e faz follow-up de leads                     | `lead.criado`, `lead.ganho`                                             |
| `edrin`  | Transforma `lead.ganho` em proposta                    | `lead.ganho`                                                            |
| `nulva`  | Cobra propostas aceitas, pedidos e faturas emitidas    | `proposta.aceita`, `pedido.criado`, `fatura.emitida`                    |

Demais apps são apenas conectáveis pelo catálogo e envelope v1, sem modelo inventado — modelo novo entra apenas quando existe fluxo real entre dois produtos.

**Escopos de chave de API e API de módulo (casca acoplada):**

Chaves de API criadas em `/account` (`POST /api/keys`) carregam um `scope`:

- `publish` (padrão, mantido em chaves existentes) — `POST /v1/events` e `POST /v1/whatsapp/messages`.
- `module` — opera entregas do ecossistema do workspace da chave sem sessão no navegador. Chave com escopo incompatível recebe `403` (`scope_forbidden`); chave inválida ou revogada segue recebendo `401` (`bad_api_key`).

| Endpoint                                   | Escopo   | Finalidade                                                                                    |
| ------------------------------------------ | -------- | --------------------------------------------------------------------------------------------- |
| `GET /v1/module/deliveries`                | `module` | Lista entregas recentes do ecossistema no workspace (filtros validados `?status=` e `?type=`) |
| `GET /v1/module/deliveries/:id`            | `module` | Detalhe da entrega com envelope, destino e tentativas (`404` fora do workspace)               |
| `POST /v1/module/deliveries/:id/redeliver` | `module` | Reenvio manual reusando o serviço existente; registra auditoria com a chave do módulo         |
| `POST /v1/module/deliveries/:id/cancel`    | `module` | Cancela repetição agendada (`409 not_scheduled` se não agendada); registra auditoria          |

```bash
curl "http://localhost:8787/v1/module/deliveries?status=failed&type=lead.ganho" \
  -H "authorization: Bearer $NUNCIA_MODULE_KEY"
```

## Recursos

| Você pode                                                                                           | Onde conferir                                                              |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Listar cada entrega com suas tentativas e desenhar as últimas 24 h numa grade de tempo              | `/timetable` · `test/integration/delivery.test.ts`                         |
| Remarcar ou cancelar uma repetição agendada; a mensagem cancelada ainda pode ser reenviada à mão    | gaveta · `e2e/ops-journey.spec.ts`                                         |
| Abrir uma tentativa: requisição assinada, cabeçalhos e corpo da resposta, latência                  | gaveta · `test/integration/delivery.test.ts`                               |
| Retentar sozinho: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; a 7ª falha é final; `410` para na hora | `src/domain/retry.ts` · `test/integration/delivery.test.ts`                |
| Reentregar uma entrega ou um lote confirmado, mantendo o `webhook-id` original                      | gaveta · `e2e/journey.spec.ts`                                             |
| Rotacionar o segredo de assinatura com janela de 24 h que leva as duas assinaturas                  | `/destinations` · `test/integration/delivery.test.ts`                      |
| Publicar eventos com chave de API e chave de idempotência                                           | `POST /v1/events` · `test/integration/delivery.test.ts`                    |
| Rotear envelopes v1 do catálogo do ecossistema, modelos de destinos irmãos e contrato público       | `GET /.well-known/ecossistema.json` · `test/integration/ecosystem.test.ts` |
| Compartilhar comprovante público com validade de uma entrega (1/7/30 dias)                          | gaveta · `test/integration/sharing.test.ts`                                |
| Convidar operadores e leitores; papéis valer no servidor                                            | `/account` · `test/integration/auth.test.ts`                               |
| Exportar tentativas em CSV ou JSON; auditoria; apagar o workspace inteiro                           | `/account` · `test/integration/auth.test.ts`                               |
| Receber webhooks assinados do Mercado Pago, Stripe e WhatsApp e enviar mensagens no WhatsApp        | `/connectors` · `test/integration/connectors.test.ts`                      |
| Vender planos anuais no cartão (2 a 12x, parte agora e o resto depois), com limites por plano       | `/account` · `test/integration/billing.test.ts`                            |

## O que valida

| Entrada / regra                                                                                                              | Servidor (autoridade)                              | Cliente (conveniência)                  | Teste                                                      |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| Cadastro: nome ≥ 2, e-mail válido, senha ≥ 12                                                                                | `src/domain/validation.ts`                         | erro inline por campo                   | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| E-mail repetido responde `409 email_taken`                                                                                   | `src/services/auth.ts`                             | erro no campo                           | `test/integration/auth.test.ts`                            |
| Login compara contra hash chamariz, para o tempo não revelar contas                                                          | `src/services/auth.ts`                             | mensagem em toast                       | `test/integration/auth.test.ts`                            |
| Recuperação: token de uso único, 30 min, encerra sessões, mesma resposta para e-mail desconhecido                            | `src/services/access-links.ts`                     | formulário lê o fragmento               | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| URL de destino precisa ser **https pública** (guarda SSRF); ≥ 1 tipo de evento                                               | `src/domain/url-guard.ts`                          | erro inline antes de enviar             | `test/integration/delivery.test.ts`, `e2e/auth.spec.ts`    |
| `type` do evento no formato `nome.verbo` (≤ 3 segmentos), corpo ≤ 2 kB guardado                                              | `src/domain/validation.ts`, `src/services/send.ts` | sugestões de tipo                       | `test/unit/domain.test.ts`                                 |
| Chave de idempotência derruba duplicada por destino (índice `UNIQUE`)                                                        | `src/services/publish.ts`                          | —                                       | `test/integration/delivery.test.ts`                        |
| Mensagem vencida é alugada antes de enviar; varreduras paralelas nunca enviam duas vezes                                     | `src/services/delivery.ts`                         | —                                       | `test/integration/delivery.test.ts`                        |
| Reentrega mantém o mesmo `webhook-id`; destino pausado recusa                                                                | `src/services/redeliver.ts`                        | modal de confirmação com contagem exata | `test/integration/delivery.test.ts`, `e2e/journey.spec.ts` |
| Comprovantes: token único, validade (1/7/30 dias) e revogação                                                                | `src/services/proofs.ts`                           | —                                       | `test/integration/sharing.test.ts`                         |
| Papéis: leitor lê, operador envia, dono gerencia; toda rota checa no servidor                                                | `src/domain/roles.ts`                              | esconde ações indisponíveis             | `test/integration/auth.test.ts`                            |
| Checagem de mesma origem nas APIs de sessão; limite de taxa em cadastro, login, recuperação, envio, publicação e comprovante | `src/routes/http.ts`, `src/services/rate-limit.ts` | —                                       | `test/integration/auth.test.ts`                            |
| Apagar o workspace exige a palavra `DELETE` **e** a senha                                                                    | `src/services/account.ts`                          | modal de perigo                         | `test/integration/auth.test.ts`                            |

## Capturas de tela

|                                                          |                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Entregas em 1440](docs/screenshots/timetable-1440.png) | ![Gaveta da entrega](docs/screenshots/timetable-detail-1440.png) |
| Entregas: cada tentativa na grade e no log               | A gaveta: requisição assinada, resposta, reentrega, comprovante  |
| ![Entregas em 390](docs/screenshots/timetable-390.png)   | ![Destinos](docs/screenshots/destinations-1440.png)              |
| Celular: o tempo desce                                   | Destinos e a janela de rotação                                   |
| ![Conectores](docs/screenshots/connectors-1440.png)      | ![Comprovante](docs/screenshots/proof-1440.png)                  |
| Contratos de conector                                    | Comprovante público                                              |

O kit sai de `npm run screenshots` (grava `capturas/<tela>-<largura>.png` em 390, 768, 1366 e 1440) e por `npm run preview` (grava `docs/assets/preview.gif` do mesmo fluxo). `public/og.png` é a prévia social. As imagens que este README referencia ficam versionadas em `docs/screenshots/`; o conjunto completo de `capturas/` fica local.

## Requisitos

- Node.js ≥ 22.18 (testado no 22.x) e npm
- Para e2e: o Chromium que `npx playwright install chromium` instala
- Qualquer máquina que rode `wrangler dev` (Linux, macOS, Windows/WSL)

## Instalar

```bash
git clone https://github.com/edsoncantuaria/nuncia.git
cd nuncia
npm ci
```

## Configuração

Tudo é variável de ambiente: `.dev.vars` no local, `wrangler secret put NOME` em produção. O `.dev.vars.example` lista os nomes.

### Obrigatórias

| Variável   | O que é                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `DATA_KEY` | Sela os segredos de assinatura. `openssl rand -base64 32`. Mínimo 12 caracteres; guarde, não se recupera |
| `APP_URL`  | Endereço público, usado nos links de e-mail, endereços de entrada e retorno do checkout                  |

Sem elas toda API responde `503 not_configured`.

### E-mail (recuperação, convites, pedidos de proposta)

| Variável                         | O que é                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `MAIL_HOST`, `MAIL_PORT`         | Servidor SMTP de envio do seu provedor (587 por padrão; a 25 é bloqueada nos Workers) |
| `MAIL_SECURE`                    | `starttls` (padrão), `tls` (porta 465) ou `none` (só dublês locais)                   |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | Credenciais SMTP; no Gmail, uma senha de app                                          |
| `MAIL_FROM`                      | Remetente permitido pela conta                                                        |
| `OPERATOR_EMAIL`                 | Recebe os pedidos de proposta da página inicial                                       |

Sem e-mail, ou se o servidor recusar, recuperação, convite e proposta respondem `503 mail_unavailable`. Nenhum token é devolvido ao navegador.

### Conectores

As credenciais pertencem à instalação, então **um** espaço pode usá-las: defina `CONNECTORS_WORKSPACE_ID`. Cadastre sua conta, abra Conectores e qualquer contrato de entrada: o diálogo mostra os nomes que faltam, o id do seu espaço e o endereço `APP_URL/in/<conector>/<token>`. A requisição precisa do endereço **e** de uma assinatura válida do provedor.

| Conector     | Variáveis e onde obter                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe       | `STRIPE_SECRET_KEY` (Developers → API keys). Crie um endpoint de webhook com o endereço de entrada e os eventos `checkout.session.completed`, `checkout.session.async_payment_succeeded`; o signing secret é `STRIPE_CONNECTOR_WEBHOOK_SECRET`                                                                                                                                            |
| Mercado Pago | `MERCADO_PAGO_ACCESS_TOKEN` (Suas integrações → aplicação → Credenciais). Webhooks → tópico Pagamentos → endereço de entrada; a assinatura secreta é `MERCADO_PAGO_WEBHOOK_SECRET`                                                                                                                                                                                                        |
| WhatsApp     | developers.facebook.com → app Business → WhatsApp → API setup: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (token permanente de usuário do sistema). Configurações do app → Básico: `WHATSAPP_APP_SECRET`. Webhooks: callback = endereço de entrada, verify token = um valor seu em `WHATSAPP_VERIFY_TOKEN`, campo `messages`. `WHATSAPP_API_VERSION` é opcional (padrão `v23.0`) |
| Pix, e-mail  | `INBOUND_SIGNING_SECRET`: `echo "whsec_$(openssl rand -base64 24)"`; o remetente assina como Standard Webhooks                                                                                                                                                                                                                                                                            |

Envio de WhatsApp com uma chave de API desse espaço (fora da janela de 24 horas a Meta só entrega templates aprovados):

```bash
curl -X POST $APP_URL/v1/whatsapp/messages -H "authorization: Bearer $NUNCIA_API_KEY" \
  -H 'content-type: application/json' -d '{"to":"<país, DDD e número>","text":"Seu pedido está pronto"}'
```

### Planos e cobrança

Os planos valem 12 meses. Os limites ficam em `src/domain/plans.ts`; os preços são seus:

| Variável                                                    | O que é                                                                                                                                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PLAN_STUDIO_PRICE_CENTS`, `PLAN_AGENCY_PRICE_CENTS`        | Preço anual em centavos; plano sem preço não é ofertado                                                                                                                                                              |
| `BILLING_CURRENCY`                                          | Padrão `brl`; precisa bater com a conta do provedor                                                                                                                                                                  |
| `BILLING_MIN_PART_CENTS`                                    | Menor pagamento parcial, padrão `500`                                                                                                                                                                                |
| `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`               | Endpoint `APP_URL/billing/webhooks/stripe`, eventos `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` |
| `MERCADO_PAGO_ACCESS_TOKEN` + `MERCADO_PAGO_WEBHOOK_SECRET` | Webhook `APP_URL/billing/webhooks/mercado-pago`, tópico Pagamentos                                                                                                                                                   |

Um provedor só aparece com a chave e o segredo de webhook. O plano começa quando o pedido é quitado; estorno total o retira. Parcelamento no Stripe existe só para contas e cartões que o Stripe suporta (por exemplo Brasil e México), e o comprador escolhe a quantidade na página do Stripe; no Mercado Pago a quantidade escolhida é o máximo oferecido. O Mercado Pago tem um segredo de webhook por aplicação: use aplicações separadas se conector e cobrança não devem dividir notificações. O espaço do operador (`CONNECTORS_WORKSPACE_ID`) não tem limites.

## Deploy

```bash
npm ci
npx wrangler login
npx wrangler d1 create nuncia
# cole o id impresso no wrangler.toml como database_id
npx wrangler d1 migrations apply nuncia --remote
npx wrangler deploy
npx wrangler secret put DATA_KEY       # openssl rand -base64 32
npx wrangler secret put APP_URL        # https://seu-dominio (sem barra no fim)
npx wrangler secret put MAIL_HOST      # e MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM, OPERATOR_EMAIL
# depois as variáveis de conectores e cobrança que usar, um `secret put` para cada
```

Antes de cobrar, faça um pagamento em modo de teste em cada provedor e confirme que o webhook chega. Nunca defina `ALLOW_INSECURE_DESTINATIONS` em produção.

## Rodar do código-fonte

```bash
npm run dev                 # wrangler dev em 127.0.0.1:8787, D1 local, cron a cada minuto
npm run db:migrate:local    # aplica as migrações D1 no banco local
```

Páginas: `/` (apresentação) · `/docs` (publicação + verificação, link do OpenAPI) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (comprovante público).

## Como testar

Os mesmos comandos do CI:

```bash
npm run check        # typecheck (dois tsconfigs) + eslint + prettier --check
npm test             # unidade + integração: o app real sobre D1 em memória, relógio/rede/e-mail dublês
npm run test:e2e     # Playwright, fluxos completos em 390, 768, 1366 e 1440
npm run screenshots  # grava capturas/ subindo o próprio servidor local
```

O `test:e2e` sobe os próprios dublês: um endpoint que recebe entregas e um SMTP que captura o e-mail de recuperação, então um clone limpo roda com `npm ci` e sem rede externa.

## Decisões

| Pasta              | O que mora lá                                                         | Por que assim e não de outro jeito                                              |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `src/domain/`      | Regras puras: reentrega, assinatura, validação, papéis, guarda de URL | Sem I/O, as regras mais difíceis são testadas sem banco                         |
| `src/services/`    | Casos de uso sobre D1 (auth, entrega, comprovantes, entregas…)        | Rotas ficam magras; uma responsabilidade por arquivo                            |
| `src/routes/`      | Rotas Hono + questões de HTTP (cookies, mesma origem, ip)             | O framework fica só na borda                                                    |
| `src/client/`      | Sem framework: módulos TS por página, bundle com esbuild              | A grade é SVG desenhado à mão; DOM virtual brigaria com ela                     |
| `src/client/i18n/` | Três catálogos + `t()`                                                | Únicos arquivos acima de 300 linhas — catálogos de texto, exceção documentada   |
| `src/seed/`        | Espaço de exemplo opcional                                            | Assinaturas e tentativas reais, só por comando explícito                        |
| `migrations/`      | SQL gerado pelo Drizzle                                               | Aplicado pelo wrangler; o helper de teste repete os mesmos arquivos             |
| `sdk/`             | Verificador TypeScript + exemplo Python                               | O lado que recebe faz parte da promessa "provável"                              |
| `e2e/`             | Specs Playwright + servidor de dublê                                  | Fluxos completos por HTTP real, inclusive a varredura do cron via `__scheduled` |
| `test/`            | Vitest: unidade + integração sobre D1 (Miniflare)                     | Mais rápido e afiado que e2e para backoff e aluguel de fila                     |

Por que fila de reentrega em D1 em vez de Queues/Durable Objects: o log precisa que tentativas e agenda sejam **linhas consultáveis** para desenhar e auditar; a varredura do cron aluga as vencidas num comando só. Por que Standard Webhooks: uma especificação que o receptor verifica com o SDK enviado. Por que Geist e Geist Mono: duas fontes variáveis locais (OFL) cobrem a interface e os cabeçalhos assinados, sem CDN. Os ícones são do Remix Icon (Apache-2.0, `public/licenses/`), embutidos no build.

## Idiomas

Inglês é o padrão; Português e Espanhol vêm no seletor (guardado por navegador). O nome do produto é o mesmo nos três.

## Perguntas frequentes

**A grade de tempo é a única visão?** Não — o log lista as mesmas entregas em texto, e a gaveta tem a tentativa inteira. A grade nunca carrega informação sozinha.

**E se um destino cair por horas?** O recuo estica até 10 h; nada se perde com o destino pausado — os eventos ficam retidos e retomam na ordem.

**Duas pessoas no mesmo workspace?** Sim, com papéis: dono (gerencia), operador (envia), leitor (lê). Convites e trocas de papel ficam na auditoria.

**O comprovante expõe o segredo?** Não — mostra a assinatura daquela entrega, não a chave; o comando de verificação no comprovante recebe o segredo do ambiente do receptor.

## Soluções de problemas

- **`wrangler dev` não sobe**: veja se a porta 8787 está livre; a primeira execução não aplica migração — migração é comando separado de propósito.
- **A recuperação responde "Este servidor não consegue enviar e-mail agora"**: o SMTP está ausente ou recusou a sessão; o log do servidor mostra o motivo.
- **A criação de destino recusa a URL informada**: só endereços https públicos passam; para receptores locais use `.dev.vars` com `ALLOW_INSECURE_DESTINATIONS=1` — nunca em produção.

## Rotas (roadmap)

- [x] Log de entregas, grade de tempo e gaveta
- [x] Remarcar ou cancelar repetição agendada
- [x] Cancelar pedido e recibo
- [x] Fila de reentrega com aluguel e recuo
- [x] Rotação de segredo com janela de duas assinaturas
- [x] Comprovantes públicos
- [x] Papéis, auditoria, exportações, exclusão de conta
- [x] Verificação no SDK (TypeScript) e exemplo Python
- [ ] Filtros por destino na API de publicação
- [ ] Portal do cliente em domínio próprio
- [x] Conectores Mercado Pago, Stripe e WhatsApp com verificação de assinatura
- [x] Planos com checkout no cartão e pagamento parcial

## Contribuir

Bugs e PRs são bem-vindos — veja [CONTRIBUTING.md](CONTRIBUTING.md) para comandos e convenções. Diffs pequenos e focados passam mais rápido.

## Licença

[MIT](LICENSE) © Edson Cantuaria. O esquema de assinatura segue a especificação [Standard Webhooks](https://www.standardwebhooks.com).

## Privacidade

O Nuncia guarda o necessário para assinar e reentregar: corpos de evento, códigos de resposta, horários. As fontes são locais; as saídas são as suas entregas, o seu servidor SMTP e os provedores que você configurar. Senhas em PBKDF2; segredos de assinatura selados com AES-GCM; links de recuperação são de uso único e viajam só no fragmento da URL, que nunca chega a log de servidor.

---

<div align="center">
<sub>Nuncia — webhooks assinados, repetidos e registrados. Feito por <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
