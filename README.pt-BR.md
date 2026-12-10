<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Logotipo do Marey" width="160">

# Marey

**Webhooks assinados num horário gráfico.**

Cada tentativa e a próxima reentrega, desenhadas onde acontecem no tempo — para _mostrar_ o que chegou, o que falhou e quando sai a próxima, em vez de caçar linha em log.

Para desenvolvedores e agências pequenas que precisam provar entrega ao cliente.

[Começo rápido](#começo-rápido) · [O que é](#o-que-é) · [Instalar](#instalar) · [Testes](#como-testar) · [Licença](#licença)

[English](README.md) · Português · [Español](README.es.md)

![CI](https://github.com/edsoncantuaria/marey/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> Este repositório é um produto de verdade para **auto-hospedagem**, não um serviço hospedado. Os conectores são **contratos de demonstração** (payloads simplificados escritos para este projeto, sem parceria ou certificação). O workspace de demonstração usa endereços `example.*` e está rotulado como dado de demo em todas as telas. A v1 não tem cobrança — um formulário pede proposta de piloto.

## O que é

O Marey recebe eventos do seu sistema por uma API de publicação pequena, assina cada entrega seguindo o padrão [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`) e desenha **cada tentativa num horário gráfico**: a distância na grade é tempo real, a próxima reentrega aparece tracejada no horário previsto e um destino com problema vira um desenho reconhecível — com a mesma entrega sempre listada como texto abaixo da grade.

O trabalho que ele resolve é a conversa "o seu sistema recebeu?": abrir a tentativa, mostrar a requisição assinada e a resposta recebida, reentregar com o mesmo `webhook-id` e entregar ao cliente um **link de comprovante público** com validade.

### O que não é

- Não é SaaS: você hospeda o seu Worker; nenhuma conta sai para fora do seu D1.
- Não é gateway: entrega apenas POST HTTP e guarda só o necessário para assinar e reentregar.
- Não é integração certificada: o catálogo de conectores (Pix, Mercado Pago, Stripe, WhatsApp, Google Sheets, n8n, e-mail) mapeia payloads de amostra e diz isso na tela.
- Não tem cobrança: a v1 tem formulário de proposta, não checkout.

## Começo rápido

```bash
npm ci
npm run dev            # http://127.0.0.1:8787 — cadastre-se no primeiro uso
```

Para ver um horário povoado (dados de demonstração, rotulados na tela):

```bash
npm run db:migrate:local
npm run seed:demo      # e-mail: demo@marey.test · senha: demo-marey-2026
```

Envie o primeiro evento:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $MAREY_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Resposta esperada: `{"messages":[{"id":"msg_…","duplicate":false}]}` com `202 Accepted` — e a tentativa aparece no horário, assinada, em menos de um minuto.

## Recursos

| Você pode                                                                                           | Onde conferir                                               |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Desenhar cada entrega das últimas 24 h numa grade de tempo, com a próxima reentrega tracejada       | `/timetable` · `test/integration/delivery.test.ts`          |
| Abrir uma tentativa: requisição assinada, cabeçalhos e corpo da resposta, latência                  | gaveta · `test/integration/delivery.test.ts`                |
| Retentar sozinho: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; a 7ª falha é final; `410` para na hora | `src/domain/retry.ts` · `test/integration/delivery.test.ts` |
| Reentregar uma entrega ou um lote confirmado, mantendo o `webhook-id` original                      | gaveta · `e2e/journey.spec.ts`                              |
| Rotacionar o segredo de assinatura com janela de 24 h que leva as duas assinaturas                  | `/destinations` · `test/integration/delivery.test.ts`       |
| Publicar eventos com chave de API e chave de idempotência                                           | `POST /v1/events` · `test/integration/delivery.test.ts`     |
| Compartilhar comprovante público com validade de uma entrega (1/7/30 dias)                          | gaveta · `test/integration/sharing.test.ts`                 |
| Convidar operadores e leitores; papéis valer no servidor                                            | `/account` · `test/integration/auth.test.ts`                |
| Exportar tentativas em CSV ou JSON; auditoria; apagar o workspace inteiro                           | `/account` · `test/integration/auth.test.ts`                |
| Mapear payloads de provedores por contratos de conector (demo)                                      | `/connectors` · `test/integration/sharing.test.ts`          |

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

|                                                         |                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Horário em 1440](docs/screenshots/timetable-1440.png) | ![Gaveta da entrega](docs/screenshots/timetable-detail-1440.png) |
| Horário: cada tentativa na grade                        | A gaveta: requisição assinada, resposta, reentrega, comprovante  |
| ![Horário em 390](docs/screenshots/timetable-390.png)   | ![Destinos](docs/screenshots/destinations-1440.png)              |
| Celular: o tempo desce                                  | Destinos e a janela de rotação                                   |
| ![Conectores](docs/screenshots/connectors-1440.png)     | ![Comprovante](docs/screenshots/proof-1440.png)                  |
| Contratos de conector (demonstração)                    | Comprovante público                                              |

O kit é gerado por `npm run screenshots` (grava `capturas/<tela>-<largura>.png` em 390, 768, 1366 e 1440) e por `npm run preview` (grava `docs/assets/preview.gif` do mesmo fluxo). `public/og.png` é a prévia social. As imagens que este README referencia ficam versionadas em `docs/screenshots/`; o conjunto completo de `capturas/` fica local.

## Requisitos

- Node.js ≥ 22.18 (testado no 22.x) e npm
- Para e2e: o Chromium que `npx playwright install chromium` instala
- Qualquer máquina que rode `wrangler dev` (Linux, macOS, Windows/WSL)

## Instalar

```bash
git clone https://github.com/edsoncantuaria/marey.git
cd marey
npm ci
```

Nenhum segredo é preciso para rodar local: o `wrangler.toml` traz um `DATA_KEY` só de desenvolvimento, e o `.dev.vars.example` lista os nomes que um deploy real preenche (nunca os valores).

## Rodar do código-fonte

```bash
npm run dev                 # wrangler dev em 127.0.0.1:8787, D1 local, cron a cada minuto
npm run db:migrate:local    # aplica as migrações D1 no banco local
npm run seed:demo           # workspace de demonstração (rotulado na tela)
```

Páginas: `/` (apresentação) · `/docs` (publicação + verificação, link do OpenAPI) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (comprovante público).

### Notas de deploy

Um deploy real precisa definir, como segredos do Worker: `DATA_KEY` (sela segredos de assinatura), SMTP (`MAIL_*`, `MAIL_FROM`), `OPERATOR_EMAIL` e `APP_URL` com o seu domínio. Crie o banco com `wrangler d1 create` e coloque o id no `wrangler.toml`. Enquanto o SMTP não estiver configurado, a recuperação responde `503 mail_unavailable` em vez de fingir que enviou.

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
| `src/services/`    | Casos de uso sobre D1 (auth, entrega, comprovantes, horário…)         | Rotas ficam magras; uma responsabilidade por arquivo                            |
| `src/routes/`      | Rotas Hono + questões de HTTP (cookies, mesma origem, ip)             | O framework fica só na borda                                                    |
| `src/client/`      | Sem framework: módulos TS por página, bundle com esbuild              | A grade é SVG desenhado à mão; DOM virtual brigaria com ela                     |
| `src/client/i18n/` | Três catálogos + `t()`                                                | Únicos arquivos acima de 300 linhas — catálogos de texto, exceção documentada   |
| `src/seed/`        | Workspace de demonstração                                             | Assinaturas e tentativas reais, para as telas mostrarem verdade, rotuladas demo |
| `migrations/`      | SQL gerado pelo Drizzle                                               | Aplicado pelo wrangler; o helper de teste repete os mesmos arquivos             |
| `sdk/`             | Verificador TypeScript + exemplo Python                               | O lado que recebe faz parte da promessa "provável"                              |
| `e2e/`             | Specs Playwright + servidor de dublê                                  | Fluxos completos por HTTP real, inclusive a varredura do cron via `__scheduled` |
| `test/`            | Vitest: unidade + integração sobre D1 (Miniflare)                     | Mais rápido e afiado que e2e para backoff e aluguel de fila                     |

Por que fila de reentrega em D1 em vez de Queues/Durable Objects: o horário precisa que tentativas e agenda sejam **linhas consultáveis** para desenhar e auditar; a varredura do cron aluga as vencidas num comando só. Por que Standard Webhooks: uma especificação que o receptor verifica com o SDK enviado. Por que só Recursive: uma fonte variável cobre interface e dados monoespaçados sem carregar duas famílias.

## Idiomas

Inglês é o padrão; Português e Espanhol vêm no seletor (guardado por navegador). O nome do produto é o mesmo nos três.

## Perguntas frequentes

**O horário é só um gráfico?** Não — a lista embaixo da grade mostra as mesmas entregas em texto, e a gaveta tem a tentativa inteira. A grade nunca carrega informação sozinha.

**E se um destino cair por horas?** O recuo estica até 10 h; nada se perde com o destino pausado — os eventos ficam retidos e retomam na ordem.

**Duas pessoas no mesmo workspace?** Sim, com papéis: dono (gerencia), operador (envia), leitor (lê). Convites e trocas de papel ficam na auditoria.

**O comprovante expõe o segredo?** Não — mostra a assinatura daquela entrega, não a chave; o comando de verificação no comprovante recebe o segredo do ambiente do receptor.

## Soluções de problemas

- **`wrangler dev` não sobe**: veja se a porta 8787 está livre; a primeira execução não aplica migração — migração é comando separado de propósito.
- **A recuperação responde "Este servidor ainda não consegue enviar e-mail"**: o SMTP não está configurado; a mensagem é o estado honesto, não defeito.
- **A criação de destino recusa a minha URL**: só endereços https públicos passam; para receptores locais use `.dev.vars` com `ALLOW_INSECURE_DESTINATIONS=1` — nunca em produção.

## Rotas (roadmap)

- [x] Grade, lista e gaveta do horário
- [x] Fila de reentrega com aluguel e recuo
- [x] Rotação de segredo com janela de duas assinaturas
- [x] Comprovantes públicos
- [x] Papéis, auditoria, exportações, exclusão de conta
- [x] Verificação no SDK (TypeScript) e exemplo Python
- [ ] Filtros por destino na API de publicação
- [ ] Portal do cliente em domínio próprio
- [ ] Integrações reais de conector (além dos contratos de demonstração)

## Contribuir

Bugs e PRs são bem-vindos — veja [CONTRIBUTING.md](CONTRIBUTING.md) para comandos e convenções. Diffs pequenos e focados passam mais rápido.

## Licença

[MIT](LICENSE) © Edson Cantuaria. O esquema de assinatura segue a especificação [Standard Webhooks](https://www.standardwebhooks.com).

## Privacidade

O Marey guarda o necessário para assinar e reentregar: corpos de evento, códigos de resposta, horários. Nenhuma chamada a terceiros em execução (fontes são locais); a única requisição de saída é a própria entrega. Senhas em PBKDF2; segredos de assinatura selados com AES-GCM; links de recuperação são de uso único e viajam só no fragmento da URL, que nunca chega a log de servidor.

---

<div align="center">
<sub>Marey — o horário gráfico que prova os seus webhooks. Feito por <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
