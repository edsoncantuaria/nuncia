<a id="readme-top"></a>

<div align="center">

<img src="public/favicon.svg" alt="Logotipo de Marey" width="160">

# Marey

**Webhooks firmados en un horario.**

Cada intento y el próximo reenvío, dibujados donde ocurren en el tiempo — para _mostrar_ qué llegó, qué falló y cuándo sale el próximo, en vez de buscar una línea en el log.

Para desarrolladores y agencias pequeñas que deben probar la entrega a sus clientes.

[Inicio rápido](#inicio-rápido) · [Qué es](#qué-es) · [Instalar](#instalar) · [Pruebas](#cómo-probar) · [Licencia](#licencia)

[English](README.md) · [Português](README.pt-BR.md) · Español

![CI](https://github.com/edsoncantuaria/marey/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> [!IMPORTANT]
> Este repositorio es un producto real para **autoalojamiento**, no un servicio hospedado. Los conectores son **contratos de demostración** (cargas simplificadas escritas para este proyecto, sin asociación ni certificación). El espacio de demostración usa direcciones `example.*` y está rotulado como datos de demo en todas las pantallas. La v1 no cobra — un formulario pide una propuesta de piloto.

## Qué es

Marey recibe eventos de tu sistema por una API de publicación pequeña, firma cada entrega según el estándar [Standard Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`) y dibuja **cada intento en un horario**: la distancia en la cuadrícula es tiempo real, el próximo reenvío aparece punteado a la hora prevista y un destino con problemas se vuelve una figura reconocible — con las mismas entregas siempre listadas como texto debajo.

El trabajo que resuelve es la conversación "¿tu sistema lo recibió?": abrir el intento, mostrar la petición firmada y la respuesta recibida, reenviar con el mismo `webhook-id` y entregar al cliente un **enlace de comprobante público** con vencimiento.

### Qué no es

- No es SaaS: despliegas tu propio Worker; ninguna cuenta sale de tu D1.
- No es un gateway: entrega solo POST HTTP y guarda lo necesario para firmar y reenviar.
- No es una integración certificada: el catálogo de conectores (Pix, Mercado Pago, Stripe, WhatsApp, Google Sheets, n8n, e-mail) mapea cargas de muestra y lo dice en pantalla.
- No cobra: la v1 tiene formulario de propuesta, no un checkout.

## Inicio rápido

```bash
npm ci
npm run dev            # http://127.0.0.1:8787 — regístrate en el primer uso
```

Para ver un horario con datos (demostración, rotulada en pantalla):

```bash
npm run db:migrate:local
npm run seed:demo      # correo: demo@marey.test · contraseña: demo-marey-2026
```

Envía el primer evento:

```bash
curl -X POST http://127.0.0.1:8787/v1/events \
  -H "authorization: Bearer $MAREY_API_KEY" -H 'content-type: application/json' \
  -d '{"type":"order.created","data":{"order_id":"ord_1"},"idempotencyKey":"ord_1"}'
```

Respuesta esperada: `{"messages":[{"id":"msg_…","duplicate":false}]}` con `202 Accepted` — y el intento aparece en el horario, firmado, en menos de un minuto.

## Funciones

| Puedes                                                                                                    | Dónde comprobarlo                                           |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Dibujar cada entrega de las últimas 24 h en una cuadrícula, con el próximo reenvío punteado               | `/timetable` · `test/integration/delivery.test.ts`          |
| Abrir un intento: petición firmada, cabeceras y cuerpo de la respuesta, latencia                          | cajón · `test/integration/delivery.test.ts`                 |
| Reintentar solo: +30 s, +5 min, +30 min, +2 h, +5 h, +10 h; el 7.º fallo es final; `410` para al instante | `src/domain/retry.ts` · `test/integration/delivery.test.ts` |
| Reenviar una entrega o un lote confirmado, con el `webhook-id` original                                   | cajón · `e2e/journey.spec.ts`                               |
| Rotar el secreto de firma con ventana de 24 h que lleva ambas firmas                                      | `/destinations` · `test/integration/delivery.test.ts`       |
| Publicar eventos con clave de API y claves de idempotencia                                                | `POST /v1/events` · `test/integration/delivery.test.ts`     |
| Compartir un comprobante público con vencimiento (1/7/30 días)                                            | cajón · `test/integration/sharing.test.ts`                  |
| Invitar operadores y lectores; los roles valen en el servidor                                             | `/account` · `test/integration/auth.test.ts`                |
| Exportar intentos en CSV o JSON; auditoría; borrar el espacio entero                                      | `/account` · `test/integration/auth.test.ts`                |
| Mapear cargas de proveedores por contratos de conector (demo)                                             | `/connectors` · `test/integration/sharing.test.ts`          |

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

|                                                         |                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| ![Horario en 1440](docs/screenshots/timetable-1440.png) | ![Cajón de la entrega](docs/screenshots/timetable-detail-1440.png) |
| Horario: cada intento en la cuadrícula                  | El cajón: petición firmada, respuesta, reenvío, comprobante        |
| ![Horario en 390](docs/screenshots/timetable-390.png)   | ![Destinos](docs/screenshots/destinations-1440.png)                |
| Móvil: el tiempo baja                                   | Destinos y la ventana de rotación                                  |
| ![Conectores](docs/screenshots/connectors-1440.png)     | ![Comprobante](docs/screenshots/proof-1440.png)                    |
| Contratos de conector (demostración)                    | Comprobante público                                                |

El kit lo genera `npm run screenshots` (graba `capturas/<pantalla>-<ancho>.png` en 390, 768, 1366 y 1440) y `npm run preview` (graba `docs/assets/preview.gif` del mismo flujo). `public/og.png` es la vista social. Las imágenes que este README referencia quedan versionadas en `docs/screenshots/`; el conjunto completo de `capturas/` queda local.

## Requisitos

- Node.js ≥ 22.18 (probado en 22.x) y npm
- Para e2e: el Chromium que instala `npx playwright install chromium`
- Cualquier máquina que ejecute `wrangler dev` (Linux, macOS, Windows/WSL)

## Instalar

```bash
git clone https://github.com/edsoncantuaria/marey.git
cd marey
npm ci
```

No hacen falta secretos para correr local: el `wrangler.toml` trae un `DATA_KEY` solo de desarrollo, y `.dev.vars.example` lista los nombres que un despliegue real completa (nunca los valores).

## Ejecutar desde el código

```bash
npm run dev                 # wrangler dev en 127.0.0.1:8787, D1 local, cron cada minuto
npm run db:migrate:local    # aplica las migraciones D1 a la base local
npm run seed:demo           # espacio de demostración (rotulado en pantalla)
```

Páginas: `/` (presentación) · `/docs` (publicación + verificación, enlace OpenAPI) · `/timetable` · `/destinations` · `/connectors` · `/account` · `/proof.html#<token>` (comprobante público).

### Notas de despliegue

Un despliegue real debe definir, como secretos del Worker: `DATA_KEY` (sella secretos de firma), SMTP (`MAIL_*`, `MAIL_FROM`), `OPERATOR_EMAIL` y `APP_URL` con tu dominio. Crea la base con `wrangler d1 create` y pon su id en `wrangler.toml`. Mientras el SMTP no esté configurado, la recuperación responde `503 mail_unavailable` en vez de fingir que envió.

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
| `src/services/`    | Casos de uso sobre D1 (auth, entrega, comprobantes, horario…)     | Las rutas quedan delgadas; una responsabilidad por archivo                           |
| `src/routes/`      | Rutas Hono + asuntos de HTTP (cookies, mismo origen, ip)          | El framework queda solo en el borde                                                  |
| `src/client/`      | Sin framework: módulos TS por página, bundle con esbuild          | La cuadrícula es SVG dibujado a mano; un DOM virtual pelearía con ella               |
| `src/client/i18n/` | Tres catálogos + `t()`                                            | Los únicos archivos arriba de 300 líneas — catálogos de texto, excepción documentada |
| `src/seed/`        | Espacio de demostración                                           | Firmas e intentos reales, para que las pantallas muestren verdad, rotulada demo      |
| `migrations/`      | SQL generado por Drizzle                                          | Lo aplica wrangler; el helper de pruebas repite los mismos archivos                  |
| `sdk/`             | Verificador TypeScript + ejemplo Python                           | El lado que recibe es parte de la promesa "probable"                                 |
| `e2e/`             | Especificaciones Playwright + servidor doble                      | Flujos completos por HTTP real, incluso el barrido del cron vía `__scheduled`        |
| `test/`            | Vitest: unidad + integración sobre D1 (Miniflare)                 | Más rápido y afilado que e2e para backoff y alquiler de cola                         |

Por qué una cola de reenvío en D1 en vez de Queues/Durable Objects: el horario necesita intentos y agenda como **filas consultables** para dibujar y auditar; el barrido del cron alquila las vencidas en una sola sentencia. Por qué Standard Webhooks: una especificación que el receptor verifica con el SDK incluido. Por qué solo Recursive: una fuente variable cubre interfaz y datos monoespaciados sin cargar dos familias.

## Idiomas

El inglés es el idioma por defecto; portugués y español vienen en el selector (guardado por navegador). El nombre del producto es el mismo en los tres.

## Preguntas frecuentes

**¿El horario es solo un gráfico?** No — la lista debajo de la cuadrícula muestra las mismas entregas en texto, y el cajón tiene el intento completo. La cuadrícula nunca lleva información sola.

**¿Y si un destino cae por horas?** El retroceso se estira hasta 10 h; no se pierde nada con el destino pausado — los eventos quedan retenidos y siguen en orden.

**¿Dos personas en un mismo espacio?** Sí, con roles: dueño (administra), operador (envía), lector (lee). Invitaciones y cambios de rol quedan en la auditoría.

**¿El comprobante expone mi secreto?** No — muestra la firma de esa entrega, no la clave; el comando de verificación del comprobante recibe el secreto del entorno del receptor.

## Solución de problemas

- **`wrangler dev` no arranca**: revisa que el puerto 8787 esté libre; la primera ejecución no aplica migraciones — la migración es un comando aparte a propósito.
- **La recuperación responde "Este servidor aún no puede enviar correo"**: el SMTP no está configurado; el mensaje es el estado honesto, no un defecto.
- **La creación de destino rechaza mi URL**: solo pasan direcciones https públicas; para receptores locales usa `.dev.vars` con `ALLOW_INSECURE_DESTINATIONS=1` — nunca en producción.

## Ruta (roadmap)

- [x] Cuadrícula, lista y cajón del horario
- [x] Cola de reenvío con alquiler y retroceso
- [x] Rotación de secreto con ventana de dos firmas
- [x] Comprobantes públicos
- [x] Roles, auditoría, exportaciones, borrado de cuenta
- [x] Verificación en SDK (TypeScript) y ejemplo Python
- [ ] Filtros por destino en la API de publicación
- [ ] Portal del cliente en dominio propio
- [ ] Integraciones reales de conectores (más allá de los contratos de demostración)

## Contribuir

Bugs y PRs son bienvenidos — mira [CONTRIBUTING.md](CONTRIBUTING.md) para comandos y convenciones. Los diffs pequeños y enfocados pasan más rápido.

## Licencia

[MIT](LICENSE) © Edson Cantuaria. El esquema de firma sigue la especificación [Standard Webhooks](https://www.standardwebhooks.com).

## Privacidad

Marey guarda lo necesario para firmar y reenviar: cuerpos de eventos, códigos de respuesta, horas. Ninguna llamada a terceros en ejecución (las fuentes son locales); la única petición saliente es la entrega misma. Contraseñas en PBKDF2; secretos de firma sellados con AES-GCM; los enlaces de recuperación son de un solo uso y viajan solo en el fragmento de la URL, que nunca llega al log del servidor.

---

<div align="center">
<sub>Marey — el horario que prueba tus webhooks. Hecho por <a href="https://edsondev.com.br">Edson Cantuaria</a>.</sub>
</div>
