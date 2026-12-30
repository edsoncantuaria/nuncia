<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Logotipo de Nuncia" width="160">

# Nuncia

**Webhooks firmados, reintentados y registrados.**

Cada intento, firma y reintento guardados — para _mostrar_ qué llegó, qué falló y cuándo sale el próximo, en vez de buscar una línea en el log.

Para desarrolladores y agencias pequeñas que deben probar la entrega a sus clientes.

[Inicio rápido](#inicio-rápido) · [Qué es](#qué-es) · [Instalar](#instalar) · [Pruebas](#cómo-probar) · [Licencia](#licencia)

[English](README.md) · [Português](README.pt-BR.md) · Español

![CI](https://github.com/edsoncantuaria/nuncia/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> Este repositorio es un producto para **autoalojamiento**, no un servicio hospedado. Llama a Mercado Pago, Stripe y WhatsApp Cloud API con **tus** credenciales; sin asociación ni certificación implícita. La configuración completa (variables, credenciales y despliegue) está en [README.md](README.md#configuration) y [README.pt-BR.md](README.pt-BR.md#configuração).

## Qué es

Nuncia recibe eventos de tu sistema por una API de publicación pequeña, firma cada entrega según el estándar [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`) y mantiene **cada intento registrado**: el registro de entregas lista cada uno con código de estado, latencia y firma, el próximo reintento queda programado (y una persona puede reprogramarlo o cancelarlo), y una rejilla de tiempo muestra las mismas entregas dibujadas contra el tiempo real.

El trabajo que resuelve es la conversación "¿tu sistema lo recibió?": abrir el intento, mostrar la petición firmada y la respuesta recibida, reenviar con el mismo `webhook-id` y entregar al cliente un **enlace de comprobante público** con vencimiento.

### Qué no es

- No es SaaS: despliegas tu propio Worker; ninguna cuenta sale de tu D1.
- No es un gateway: entrega solo POST HTTP y guarda lo necesario para firmar y reenviar.

## Inicio rápido

```bash
npm ci
cp .dev.vars.example .dev.vars   # define DATA_KEY (12+ caracteres) y APP_URL=http://127.0.0.1:8787
npm run db:migrate:local
npm run dev                      # http://127.0.0.1:8787, regístrate en el primer uso
```

Opcional y solo local: `npm run seed:demo` crea un espacio de ejemplo e imprime una contraseña aleatoria una sola vez.

Envía el primer evento:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $NUNCIA_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Respuesta esperada: `{"messages":[{"id":"msg_…","duplicate":false}]}` con `202 Accepted` — y el intento aparece en el registro de entregas, firmado, en menos de un minuto.

### Catálogo del ecosistema, sobre v1 y modo doble

Nuncia funciona en dos modos:

- **Modo standalone** — producto completo por sí solo (sesión en el navegador, horario/timetable, destinos, conectores, comprobantes públicos, roles, auditoría y facturación), con webhooks genéricos `{type, data, idempotencyKey?}` entregados como `{type, timestamp, data}`.
- **Modo acoplado (ecosistema)** — enruta el catálogo v1 de 18 eventos con validación de sobre, plantillas de destino justificadas y API de módulo con alcance para que una carcasa (como Ostiva) liste, inspeccione, reenvíe y cancele entregas del ecosistema sin exigir inicio de sesión aparte en Nuncia.

Los eventos del catálogo de 18 tipos del ecosistema (`lead.criado`, `lead.ganho`, `lead.perdido`, `conversa.transferida`, `conversa.resolvida`, `proposta.enviada`, `proposta.aceita`, `proposta.recusada`, `cobranca.criada`, `cobranca.paga`, `cobranca.vencida`, `pedido.criado`, `pedido.cancelado`, `tarefa.concluida`, `fatura.emitida`, `fatura.paga`, `reserva.criada`, `reserva.cancelada`) exigen el sobre v1 completo en `POST /v1/events` (`id`, `type`, `version: 1`, `occurred_at`, `source`, `environment`, `tenant_ref`, `idempotency_key`, `data`, más los opcionales `correlation_id`, `causation_id`, `links.status_callback`) y se entregan con el sobre completo como cuerpo firmado. Los eventos fuera del catálogo siguen aceptados en formato genérico `{type, data, idempotencyKey?}` y se entregan como `{type, timestamp, data}`. Contrato público: `GET /.well-known/ecossistema.json`.

**Plantillas de destino (solo con flujo real):**

| Plantilla | Flujo real entre productos                                   | Eventos suscritos                                                       |
| --------- | ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `ostiva`  | Cierra `lead.ganho` y recibe retornos en el hilo del negocio | `proposta.aceita`, `cobranca.paga`, `pedido.criado`, `tarefa.concluida` |
| `tovena`  | Califica y hace seguimiento de leads                         | `lead.criado`, `lead.ganho`                                             |
| `edrin`   | Convierte `lead.ganho` en propuesta                          | `lead.ganho`                                                            |
| `nulva`   | Cobra propuestas aceptadas, pedidos y facturas emitidas      | `proposta.aceita`, `pedido.criado`, `fatura.emitida`                    |

Los demás apps se conectan solo mediante el catálogo y el sobre v1, sin plantillas inventadas — una plantilla nueva solo entra cuando hay un flujo real entre dos productos.

**Alcances de clave de API y API de módulo (carcasa acoplada):**

Las claves de API creadas en `/account` (`POST /api/keys`) llevan un `scope`:

- `publish` (predeterminado, conservado en claves existentes) — `POST /v1/events` y `POST /v1/whatsapp/messages`.
- `module` — opera entregas del ecosistema del espacio de trabajo de la clave sin sesión de navegador. Una clave con alcance incompatible recibe `403` (`scope_forbidden`); una clave inválida o revocada sigue recibiendo `401` (`bad_api_key`).

| Endpoint                                   | Alcance  | Propósito                                                                                                  |
| ------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /v1/module/deliveries`                | `module` | Lista entregas recientes del ecosistema en el espacio de trabajo (filtros validados `?status=` y `?type=`) |
| `GET /v1/module/deliveries/:id`            | `module` | Detalle de la entrega con sobre, destino e intentos (`404` fuera del espacio de trabajo)                   |
| `POST /v1/module/deliveries/:id/redeliver` | `module` | Reenvío manual reusando el servicio existente; registra auditoría con la clave del módulo                  |
| `POST /v1/module/deliveries/:id/cancel`    | `module` | Cancela un reintento programado (`409 not_scheduled` si no está programado); registra auditoría            |

```bash
curl "http://localhost:8787/v1/module/deliveries?status=failed&type=lead.ganho" \
  -H "authorization: Bearer $NUNCIA_MODULE_KEY"
```

## Funciones

| Puedes                                                                                                    | Dónde comprobarlo                                                          |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Listar cada entrega con sus intentos y dibujar las últimas 24 h en una rejilla de tiempo                  | `/timetable` · `test/integration/delivery.test.ts`                         |
| Reprogramar o cancelar un reintento programado; el mensaje cancelado aún puede reenviarse a mano          | cajón · `e2e/ops-journey.spec.ts`                                          |
| Abrir un intento: petición firmada, cabeceras y cuerpo de la respuesta, latencia                          | cajón · `test/integration/delivery.test.ts`                                |
| Reintentar solo: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; el 7.º fallo es final; `410` para al instante | `src/domain/retry.ts` · `test/integration/delivery.test.ts`                |
| Reenviar una entrega o un lote confirmado, con el `webhook-id` original                                   | cajón · `e2e/journey.spec.ts`                                              |
| Rotar el secreto de firma con ventana de 24 h que lleva ambas firmas                                      | `/destinations` · `test/integration/delivery.test.ts`                      |
| Publicar eventos con clave de API y claves de idempotencia                                                | `POST /v1/events` · `test/integration/delivery.test.ts`                    |
| Enrutar sobres v1 del catálogo del ecosistema, plantillas de destinos hermanos y contrato público         | `GET /.well-known/ecossistema.json` · `test/integration/ecosystem.test.ts` |
| Compartir un comprobante público con vencimiento (1/7/30 días)                                            | cajón · `test/integration/sharing.test.ts`                                 |
| Invitar operadores y lectores; los roles valen en el servidor                                             | `/account` · `test/integration/auth.test.ts`                               |
| Exportar intentos en CSV o JSON; auditoría; borrar el espacio entero                                      | `/account` · `test/integration/auth.test.ts`                               |
| Recibir webhooks firmados de Mercado Pago, Stripe y WhatsApp                                              | `/connectors` · `test/integration/connectors.test.ts`                      |
| Vender planes anuales con tarjeta (2 a 12 cuotas o en partes)                                             | `/account` · `test/integration/billing.test.ts`                            |

## Qué valida

| Entrada / regla                                                                                                                       | Servidor (autoridad)                               | Cliente (comodidad)                     | Prueba                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| Registro: nombre ≥ 2, correo válido, contraseña ≥ 12                                                                                  | `src/domain/validation.ts`                         | error inline por campo                  | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| Correo repetido responde `409 email_taken`                                                                                            | `src/services/auth.ts`                             | error en el campo                       | `test/integration/auth.test.ts`                            |
| El login compara contra un hash señuelo, para que el tiempo no revele cuentas                                                         | `src/services/auth.ts`                             | mensaje en toast                        | `test/integration/auth.test.ts`                            |
| Recuperación: token de un solo uso, 30 min, cierra sesiones, misma respuesta para correos desconocidos                                | `src/services/access-links.ts`                     | el formulario lee el fragmento          | `test/integration/auth.test.ts`, `e2e/auth.spec.ts`        |
| La URL de destino debe ser **https pública** (guarda SSRF); ≥ 1 tipo de evento                                                        | `src/domain/url-guard.ts`                          | error inline antes de enviar            | `test/integration/delivery.test.ts`, `e2e/auth.spec.ts`    |
| El `type` del evento sigue `nombre.verbo` (≤ 3 segmentos), cuerpo ≤ 2 kB guardado                                                     | `src/domain/validation.ts`, `src/services/send.ts` | sugerencias de tipo                     | `test/unit/domain.test.ts`                                 |
| La clave de idempotencia descarta duplicados por destino (índice `UNIQUE`)                                                            | `src/services/publish.ts`                          | —                                       | `test/integration/delivery.test.ts`                        |
| El mensaje vencido se alquila antes de enviar; barridos paralelos nunca envían dos veces                                              | `src/services/delivery.ts`                         | —                                       | `test/integration/delivery.test.ts`                        |
| El reenvío mantiene el mismo `webhook-id`; un destino pausado lo rechaza                                                              | `src/services/redeliver.ts`                        | modal de confirmación con conteo exacto | `test/integration/delivery.test.ts`, `e2e/journey.spec.ts` |
| Comprobantes: token único, vencimiento (1/7/30 días) y revocación                                                                     | `src/services/proofs.ts`                           | —                                       | `test/integration/sharing.test.ts`                         |
| Roles: lector lee, operador envía, dueño administra; cada ruta lo revisa en el servidor                                               | `src/domain/roles.ts`                              | oculta acciones no disponibles          | `test/integration/auth.test.ts`                            |
| Verificación de mismo origen en las APIs de sesión; límite de tasa en registro, login, recuperación, envío, publicación y comprobante | `src/routes/http.ts`, `src/services/rate-limit.ts` | —                                       | `test/integration/auth.test.ts`                            |
| Borrar el espacio exige la palabra `DELETE` **y** la contraseña                                                                       | `src/services/account.ts`                          | modal de peligro                        | `test/integration/auth.test.ts`                            |

## Capturas

|                                                          |                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| ![Entregas en 1440](docs/screenshots/timetable-1440.png) | ![Cajón de la entrega](docs/screenshots/timetable-detail-1440.png) |
| Entregas: cada intento en la rejilla y en el registro    | El cajón: petición firmada, respuesta, reenvío, comprobante        |
| ![Entregas en 390](docs/screenshots/timetable-390.png)   | ![Destinos](docs/screenshots/destinations-1440.png)                |
| Móvil: el tiempo baja                                    | Destinos y la ventana de rotación                                  |
| ![Conectores](docs/screenshots/connectors-1440.png)      | ![Comprobante](docs/screenshots/proof-1440.png)                    |
| Contratos de conector                                    | Comprobante público                                                |

El kit sale de `npm run screenshots` (graba `capturas/<pantalla>-<ancho>.png` en 390, 768, 1366 y 1440) y `npm run preview` (graba `docs/assets/preview.gif` del mismo flujo). `public/og.png` es la vista social. Las imágenes que este README referencia quedan versionadas en `docs/screenshots/`; el conjunto completo de `capturas/` queda local.

## Requisitos

- Node.js ≥ 22.18 (probado en 22.x) y npm
- Para e2e: el Chromium que instala `npx playwright install chromium`
- Cualquier máquina que ejecute `wrangler dev` (Linux, macOS, Windows/WSL)

## Instalar

```bash
git clone https://github.com/edsoncantuaria/nuncia.git
cd nuncia
npm ci
```

La configuración local va en `.dev.vars`; `.dev.vars.example` lista los nombres.

## Ejecutar desde el código

```bash
npm run dev                 # wrangler dev en 127.0.0.1:8787, D1 local, cron cada minuto
npm run db:migrate:local    # aplica las migraciones D1 a la base local
```

Páginas: `/` (presentación) · `/docs` (publicación + verificación, enlace OpenAPI) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (comprobante público).

Despliegue: ver [README.md](README.md#deploy).

## Cómo probar

Los mismos comandos del CI:

```bash
npm run check        # typecheck (dos tsconfigs) + eslint + prettier --check
npm test             # unidad + integración: la app real sobre D1 en memoria, reloj/red/correo dobles
npm run test:e2e     # Playwright, flujos completos en 390, 768, 1366 y 1440
npm run screenshots  # graba capturas/ levantando su propio servidor local
```

`test:e2e` levanta sus propios dobles: un endpoint que recibe entregas y un SMTP que captura el correo de recuperación, así un clon limpio corre con `npm ci` y sin red externa.

## Decisiones

| Carpeta            | Qué vive ahí                                                      | Por qué así y no de otra forma                                                       |
| ------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `src/domain/`      | Reglas puras: reintentos, firma, validación, roles, guarda de URL | Sin I/O, las reglas más difíciles se prueban sin base de datos                       |
| `src/services/`    | Casos de uso sobre D1 (auth, entrega, comprobantes, entregas…)    | Las rutas quedan delgadas; una responsabilidad por archivo                           |
| `src/routes/`      | Rutas Hono + asuntos de HTTP (cookies, mismo origen, ip)          | El framework queda solo en el borde                                                  |
| `src/client/`      | Sin framework: módulos TS por página, bundle con esbuild          | La cuadrícula es SVG dibujado a mano; un DOM virtual pelearía con ella               |
| `src/client/i18n/` | Tres catálogos + `t()`                                            | Los únicos archivos arriba de 300 líneas — catálogos de texto, excepción documentada |
| `src/seed/`        | Espacio de ejemplo opcional                                       | Firmas e intentos reales, solo con un comando explícito                              |
| `migrations/`      | SQL generado por Drizzle                                          | Lo aplica wrangler; el helper de pruebas repite los mismos archivos                  |
| `sdk/`             | Verificador TypeScript + ejemplo Python                           | El lado que recibe es parte de la promesa "probable"                                 |
| `e2e/`             | Especificaciones Playwright + servidor doble                      | Flujos completos por HTTP real, incluso el barrido del cron vía `__scheduled`        |
| `test/`            | Vitest: unidad + integración sobre D1 (Miniflare)                 | Más rápido y afilado que e2e para backoff y alquiler de cola                         |

Por qué una cola de reenvío en D1 en vez de Queues/Durable Objects: el registro necesita intentos y agenda como **filas consultables** para dibujar y auditar; el barrido del cron alquila las vencidas en una sola sentencia. Por qué Standard Webhooks: una especificación que el receptor verifica con el SDK incluido. Por qué Geist y Geist Mono: dos fuentes variables locales (OFL) cubren la interfaz y las cabeceras firmadas, sin CDN. Los iconos son de Remix Icon (Apache-2.0, `public/licenses/`), incrustados en el build.

## Idiomas

El inglés es el idioma por defecto; portugués y español vienen en el selector (guardado por navegador). El nombre del producto es el mismo en los tres.

## Preguntas frecuentes

**¿La rejilla de tiempo es la única vista?** No — el registro muestra las mismas entregas en texto, y el cajón tiene el intento completo. La cuadrícula nunca lleva información sola.

**¿Y si un destino cae por horas?** El retroceso se estira hasta 10 h; no se pierde nada con el destino pausado — los eventos quedan retenidos y siguen en orden.

**¿Dos personas en un mismo espacio?** Sí, con roles: dueño (administra), operador (envía), lector (lee). Invitaciones y cambios de rol quedan en la auditoría.

**¿El comprobante expone el secreto?** No — muestra la firma de esa entrega, no la clave; el comando de verificación del comprobante recibe el secreto del entorno del receptor.

## Solución de problemas

- **`wrangler dev` no arranca**: revisa que el puerto 8787 esté libre; la primera ejecución no aplica migraciones — la migración es un comando aparte a propósito.
- **La recuperación responde "Este servidor aún no puede enviar correo"**: el SMTP no está configurado; el mensaje es el estado honesto, no un defecto.
- **La creación de destino rechaza la URL indicada**: solo pasan direcciones https públicas; para receptores locales usa `.dev.vars` con `ALLOW_INSECURE_DESTINATIONS=1` — nunca en producción.

## Ruta (roadmap)

- [x] Registro de entregas, rejilla de tiempo y cajón
- [x] Reprogramar o cancelar reintento programado
- [x] Cancelar pedido y recibo
- [x] Cola de reenvío con alquiler y retroceso
- [x] Rotación de secreto con ventana de dos firmas
- [x] Comprobantes públicos
- [x] Roles, auditoría, exportaciones, borrado de cuenta
- [x] Verificación en SDK (TypeScript) y ejemplo Python
- [ ] Filtros por destino en la API de publicación
- [ ] Portal del cliente en dominio propio
- [x] Conectores Mercado Pago, Stripe y WhatsApp con verificación de firma
- [x] Planes con pago con tarjeta y pago parcial

## Contribuir

Bugs y PRs son bienvenidos — mira [CONTRIBUTING.md](CONTRIBUTING.md) para comandos y convenciones. Los diffs pequeños y enfocados pasan más rápido.

## Licencia

[MIT](LICENSE) © Edson Cantuaria. El esquema de firma sigue la especificación [Standard Webhooks](https://www.standardwebhooks.com).

## Privacidad

Nuncia guarda lo necesario para firmar y reenviar: cuerpos de eventos, códigos de respuesta, horas. Las fuentes son locales; las salidas son tus entregas, tu servidor SMTP y los proveedores que configures. Contraseñas en PBKDF2; secretos de firma sellados con AES-GCM; los enlaces de recuperación son de un solo uso y viajan solo en el fragmento de la URL, que nunca llega al log del servidor.

---

<div align="center">
<sub>Nuncia — webhooks firmados, reintentados y registrados. Hecho por <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
