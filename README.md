# Skull King Online

Una versión en línea de _Skull King_ (juego de bazas con apuestas, de 3 a 8 piratas) para jugar con amigos desde el navegador: creas una sala, compartes el enlace y completas la mesa con bots si hace falta.

**Jugar:** <https://skullking.jcoaks.workers.dev>

> Estado: **publicado** en Cloudflare (motor, bots, servidor, web, módulos, ilustraciones y e2e). Historial de cambios en [`docs/changelog.html`](docs/changelog.html). Antes de anunciarlo al público falta limitar la creación de salas y las conexiones sin unirse (ver [`docs/deploy-cloudflare.md`](docs/deploy-cloudflare.md)).

## Cómo se juega

Cada ronda recibes una carta más que en la anterior. Apuestas en secreto cuántas bazas ganarás y, cuando todos apuestan, se revelan todas a la vez; luego intentas ganar exactamente esas. Pirata, Sirena, Skull King, Tigresa y Huida cambian el resultado de cada baza. Módulos opcionales: Kraken y Ballena Blanca, Botín y poderes de piratas.

Manual: [`docs/manual.md`](docs/manual.md). Reglas para el código: [`config/skullking-rules.json`](config/skullking-rules.json).

## Cómo jugarlo en local

Requisitos: Node 22+ y pnpm 9.

```sh
pnpm install
pnpm --filter @skullking/web build
pnpm --filter @skullking/server dev      # http://localhost:8787 (web + API + WebSockets)
```

Para desarrollar la web con recarga en caliente: `pnpm dev` (Worker en 8787, Vite en 5173).

| Comando                                      | Qué hace                                                                                                                                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` / `typecheck` / `test` / `build` | Lo mismo que la CI                                                                                                                                                                                    |
| `pnpm e2e`                                   | Playwright: partidas en Chromium con bots (3 y 8 asientos), recarga, pausa por desconexión y módulos. Arranca su propio Worker en el puerto 8799 con pausas cortas (`FAST_TIMERS=1`); tarda unos 30 s |
| `pnpm --filter @skullking/server smoke`      | Partida completa por WebSocket contra un Worker en marcha (`BASE=<url>` para otro)                                                                                                                    |
| `pnpm --filter @skullking/server run deploy` | Publica en Cloudflare (ver [`docs/deploy-cloudflare.md`](docs/deploy-cloudflare.md))                                                                                                                  |

La primera vez que corras el e2e: `pnpm --filter @skullking/e2e exec playwright install chromium`.

## Estructura

```
apps/server        Worker de Cloudflare + un Durable Object por sala (room-core.ts es la lógica pura)
apps/web           interfaz React; ilustraciones en apps/web/public/art
packages/engine    motor de reglas, vistas por jugador y bots (TypeScript puro)
packages/protocol  mensajes cliente ↔ servidor validados con Zod
config/            reglas y vectores de prueba del motor
e2e/               Playwright + jugadores por WebSocket
docs/              manual, arquitectura, interfaz, plan, despliegue, changelog y prototipo visual
scripts/art/       generación de ilustraciones con Gemini y su registro
assets-src/art/    manifiesto de cada petición de imagen (los originales no van a git)
```

## Documentación

| Archivo                              | Contenido                                                               |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `docs/changelog.html`                | Cambios del proyecto y cada imagen generada, con su prompt              |
| `docs/manual.md`                     | Manual para jugadores                                                   |
| `config/skullking-rules.json`        | Reglas (fuente de verdad del motor)                                     |
| `config/skullking-test-vectors.json` | Casos de prueba: bazas, jugadas legales, puntuaciones, repartos         |
| `docs/stack.md`                      | Arquitectura, protocolo, fases, bots y seguridad                        |
| `docs/ui-spec.md`                    | Pantallas y decisiones de interfaz                                      |
| `docs/assets-necesarios.html`        | Catálogo de ilustraciones (imprescindibles y deseables) con sus prompts |
| `docs/prototype/propuesta.html`      | Propuesta visual del estilo «carta náutica»                             |
| `docs/plan.md`                       | Hitos, decisiones tomadas y abiertas                                    |
| `docs/deploy-cloudflare.md`          | Despliegue en Cloudflare                                                |

## Ilustraciones

Las ilustraciones son originales, generadas con Gemini a partir de los prompts de `docs/assets-necesarios.html` (estilo de grabado náutico, sin texto). En las cartas, el color de cada tipo se conserva como marco (pirata rojo, Skull King dorado, sirena turquesa…) para que se reconozcan a simple vista.

```sh
# La clave se toma de GEMINI_API_KEY o de ../.env.local (fuera del repo). Nunca va en el código.
python3 scripts/art/gen.py gemini-3.1-flash-image cartas/sirena-b.webp --ref <imagen de estilo>
python3 scripts/art/post.py cartas/sirena-b.webp   # recorta, redimensiona y exporta a apps/web/public/art (necesita Pillow)
node scripts/art/changelog.mjs                     # actualiza la tabla de imágenes de docs/changelog.html
```

Cada petición queda en `assets-src/art/manifest.json`. Los originales a tamaño completo se guardan en `assets-src/art/raw/`, que está fuera de git por su peso.

## Cómo está hecho

| Capa            | Tecnología                                                                     |
| --------------- | ------------------------------------------------------------------------------ |
| Motor de reglas | TypeScript puro, estado inmutable, vistas por jugador                          |
| Servidor        | Cloudflare Workers con un Durable Object por sala y WebSockets con hibernación |
| Protocolo       | Mensajes tipados y validados con Zod                                           |
| Web             | React 19, Vite, Tailwind CSS 4, Zustand, Motion, React Router                  |
| Pruebas         | Vitest, Testing Library, Playwright                                            |

<sub>_Skull King_ es un juego de Grandpa Beck's Games. Este es un proyecto de fans para jugar entre amigos, sin fines comerciales; las ilustraciones son originales.</sub>
