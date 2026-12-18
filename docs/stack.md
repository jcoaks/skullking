# Skull King Online: stack y arquitectura

Misma base que `~/projects/avalon` (referencia de arquitectura: leer `avalon/docs/stack.md` y el código de `loveletter` antes de escribir código). Reglas: `config/skullking-rules.json`. Casos de prueba: `config/skullking-test-vectors.json`. Interfaz: `docs/ui-spec.md`.

## Resumen

| Capa              | Elección                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Lenguaje          | TypeScript estricto en todo el proyecto                                                             |
| Monorepo          | pnpm workspaces (`packages/*`, `apps/*`, `e2e`), paquetes `@skullking/*`                            |
| Frontend          | React 19 + Vite (SPA), React Router                                                                 |
| Estilos           | Tailwind CSS 4 con los tokens de `ui-spec.md`; fuentes autoalojadas (Fontsource)                    |
| Animaciones       | Motion (reparto, carta a la mesa, baza hacia el ganador, revelación de apuestas)                    |
| Estado en cliente | Zustand, alimentado por los mensajes del servidor                                                   |
| Tiempo real       | WebSockets; en el cliente, PartySocket (reconexión automática)                                      |
| Servidor          | Cloudflare Workers + un Durable Object por sala (WebSockets con hibernación, almacenamiento SQLite) |
| Validación        | Zod para todos los mensajes, compartido entre cliente y servidor                                    |
| Hosting           | Cloudflare: Worker + frontend como assets estáticos (`skullking.<cuenta>.workers.dev`)              |
| Pruebas           | Vitest (motor, protocolo, sala, pantallas), Playwright (partidas completas contra bots)             |
| Calidad           | Biome, GitHub Actions (lint, tipos, pruebas, build)                                                 |

## Estructura

```
config/skullking-rules.json           reglas (fuente de verdad)
config/skullking-test-vectors.json    casos que el motor debe cumplir
packages/engine                       motor: TypeScript puro, sin red ni UI (+ bots)
packages/protocol                     esquemas Zod de mensajes y tipos compartidos
apps/server                           Worker + Durable Object "Room"
apps/web                              React + Vite
e2e/                                  Playwright + bots por WebSocket
docs/                                 manual.md, stack.md, ui-spec.md, plan.md, deploy-cloudflare.md, prototype/
```

## Principios heredados de Avalon y Love Letter

- **El servidor manda.** El cliente solo recibe una vista por jugador (`RoomView`/`PlayerView`): nunca la mano ajena, el mazo sobrante ni las apuestas antes de la revelación.
- Motor puro `(estado, acción) → estado`. Toda la aleatoriedad (barajar, primer repartidor) entra como semilla, para reproducir partidas en pruebas.
- `viewFor(estado, jugador)` proyecta solo lo que ese jugador puede saber.
- `room-core.ts` es puro (se prueba sin Cloudflare); `room.ts` solo adapta WebSockets, almacenamiento y alarmas.
- Sin cuentas: token de asiento aleatorio (128 bits) en `localStorage`; códigos de sala de 6 caracteres sin ambiguos (sin 0/O ni 1/I) generados con `crypto.getRandomValues`.
- Límite de tamaño y de frecuencia de mensajes. Nombres de 2 a 20 caracteres, únicos y escapados.
- Una desconexión pausa la partida; el anfitrión puede terminarla tras 120 s. Al volver, el jugador recupera el tiempo que le quedaba (no uno nuevo). Una alarma borra las salas sin órdenes durante 6 h, aunque quede alguna pestaña abierta (se cierra con el código `roomClosed`).

## Motor (`packages/engine`)

### Fases

```
bidding → bids_revealed → playing ⟲ (trick_done → [power]) → round_scored → … ×rondas → game_over
```

| Fase            | Qué ocurre                                                                             |
| --------------- | -------------------------------------------------------------------------------------- |
| `lobby`         | Sala de espera: jugadores, bots, módulos, temporizadores.                              |
| `dealing`       | Baraja con semilla, reparte `cardsInRound` cartas, fija quién abre. Interludio breve.  |
| `bidding`       | Apuestas simultáneas y ocultas. La vista pública muestra `hasBid`, nunca el valor.     |
| `bids_revealed` | Pausa (≈8 s, la da la alarma) con todas las apuestas visibles.                         |
| `playing`       | Un turno a la vez en sentido horario.                                                  |
| `trick_done`    | Pausa (≈5 s) mostrando la baza y su ganador.                                           |
| `power`         | Solo con poderes de piratas: el ganador resuelve el poder de su Pirata.                |
| `round_scored`  | Hoja de puntos. Todos reconocen para seguir (bots, automático); a los 60 s sigue sola. |
| `game_over`     | Clasificación; el anfitrión puede iniciar otra partida.                                |

### Acciones

| Acción                             | Quién                             | Validación                                                                                                |
| ---------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `bid { amount }`                   | Cualquiera, en `bidding`, una vez | `0 ≤ amount ≤ cartas de la ronda`                                                                         |
| `play_card { cardId, tigressAs? }` | El jugador en turno               | La carta está en su mano y es legal; `tigressAs ∈ {pirate, escape}` es obligatorio solo con la Tigresa    |
| `use_power { … }`                  | Ganador de la baza, en `power`    | Depende del pirata (`rosie`: jugador; `bendt`: 2 cartas a descartar; `rascal`: 0/10/20; `harry`: −1/0/+1) |
| `ack_round`                        | Cualquiera, en `round_scored`     | Cuando todos los humanos reconocen, avanza (o a los 60 s, haya temporizadores o no)                       |

### Funciones críticas (con pruebas dedicadas)

- `legalCards(hand, trick)`: se calcula en el servidor y se incluye en la `PlayerView` del jugador en turno. El cliente solo atenúa lo ilegal; no decide.
- `resolveTrick(trick, modules)`: la cadena de `play.trickResolution` del JSON. Devuelve `{ winner | null, nextLeader, destroyed, bonus, captures, alliances }`.
- `scoreRound(...)`: puntos base más bonos solo con acierto; puntúa contra la apuesta final (tras Harry).
- `cardsInRound(players, round, deckSize)`: `min(ronda, ⌊mazo ÷ jugadores⌋)`.

Los tres primeros se prueban contra `config/skullking-test-vectors.json` (29 bazas, 10 jugadas legales, 11 puntuaciones, 8 repartos).

### Simulación

Miles de partidas aleatorias de 3 a 8 jugadores, con y sin módulos, con semillas. Invariantes:

- Nunca se reparte más de lo que tiene el mazo.
- Cada baza tiene 0 o 1 ganador; con 0 solo si hay Kraken o Ballena.
- Suma de bazas ganadas ≤ cartas de la ronda; sin Kraken ni Ballena, igual.
- Siempre existe al menos una carta legal para el jugador en turno.
- Puntos totales = suma de rondas.

## Información pública y privada

| Pública                                                                | Privada (solo el dueño)                   |
| ---------------------------------------------------------------------- | ----------------------------------------- |
| Ronda, repartidor, quién abre                                          | Tu mano                                   |
| Quién ya apostó; todas las apuestas tras la revelación                 | Tu apuesta antes de la revelación         |
| Cartas de la baza en curso, quién las jugó y la elección de la Tigresa | Cartas legales (solo al jugador en turno) |
| Bazas ganadas por jugador en la ronda                                  | Resultado de Juanita Jade                 |
| Bazas cerradas de la ronda (se puede consultar)                        | Cartas robadas con Bendt                  |
| Número de cartas en cada mano                                          | —                                         |
| Hoja de puntos, bonos y alianzas                                       | —                                         |

El mazo sobrante no sale del servidor.

## Servidor (`apps/server`)

- Cada sala es un Durable Object identificado por su código. Guarda el estado, acepta los WebSockets de sus jugadores y es la única autoridad.
- Flujo: mensaje del cliente → validación con Zod → sala o motor lo aplica (o lo rechaza con un código de error) → cada jugador recibe su `RoomView`.
- El estado persiste en el almacenamiento del Durable Object: un reinicio o una reconexión no pierde la partida.
- La alarma de la sala mueve los tiempos: pausas entre fases, bots, temporizadores de apuesta y de turno, limpieza de salas.

### API

| Ruta                       | Uso                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `POST /api/rooms` `{name}` | Crea la sala y el asiento del anfitrión → `{code, playerId, seatToken}`                 |
| `GET /api/rooms/:code`     | Estado público: `{code, status, playerCount, joinable}`; 404 si no existe               |
| `GET /api/rooms/:code/ws`  | WebSocket. Primer mensaje: `join` con `name` (asiento nuevo) o `seatToken` (reconexión) |

Mensajes del cliente: `join`, `set_ready`, `configure`, `kick`, `start`, `action`, `leave`, `end_game`, `new_game`, `ping`. Del servidor: `welcome`, `room`, `error`, `kicked`, `pong`. El WebSocket solo acepta el origen propio (o `localhost` en desarrollo).

`configure` (solo anfitrión, en `lobby`): módulos (`kraken_whale`, `loot`, `pirate_powers`), temporizador de apuesta (`null | 30 | 60 | 90` s), temporizador de turno (`null | 20 | 30 | 60` s), rondas (`5 | 10`) y número de bots (0 a 7; el total de asientos no pasa de 8).

Si un jugador sale en plena partida, un bot ocupa su asiento. Si el anfitrión sale, el rol pasa a otro humano.

## Bots

En `packages/engine/src/bot.ts`; frases en `bot-talk.ts`. Deciden solo con su `PlayerView` y apuntes privados (qué cartas especiales han salido). Siempre están listos y conectados; no pausan la partida ni son anfitriones.

- **Apuesta (heurística):** suma de «bazas probables»: Skull King ≈ 0,9, Sirena ≈ 0,5, Pirata ≈ 0,8, Tigresa ≈ 0,6, Jolly Roger alto (≥ 10) ≈ 0,7, 14 de otro palo ≈ 0,5, resto ≈ 0. Redondea y limita a `0..r`.
- **Jugada:** si le faltan bazas, juega la carta legal más barata que gana; si ya cumplió o se pasaría, juega la carta legal que pierde con más seguridad (Huida, número bajo). Guarda la Sirena para el Skull King si ya salió.
- **Tigresa:** Pirata si necesita ganar, Huida si no.
- **Cadencia:** misma alarma de la sala; ≈0,9 s para apostar y ≈1,2 s por jugada, para que la mesa los siga.
- **Temporizadores vencidos:** el servidor usa la misma lógica del bot para apostar o jugar por un humano que no responde.

## Seguridad

- El cliente nunca recibe manos ajenas, el mazo sobrante ni apuestas sin revelar.
- Toda acción se valida dos veces: esquema (Zod) y reglas (motor: turno, fase, legalidad).
- Token de asiento de 128 bits en `localStorage`, nunca mostrado a otros.
- Límite de mensajes por conexión y de tamaño de mensaje. Nombres escapados.
- Sin datos personales: solo un nombre visible por partida.
- Detalle del despliegue y de los secretos de Cloudflare: [`deploy-cloudflare.md`](deploy-cloudflare.md).

## Web (`apps/web`)

- `store/room.ts`: conexión PartySocket, token por sala, vista y errores. Tras reconectar no se actúa hasta recibir una vista nueva.
- `components/table/`: la mesa (asientos, baza central, carta de triunfo, mano). Todas las pantallas de mesa la reutilizan.
- `screens/`: `entry/` (inicio, unirse, sala de espera, reglas), `round/` (apuesta, juego, baza resuelta, hoja de puntos), `special/` (elección de Tigresa, poderes, final, pausa, salir).
- `/reglas` carga el manual dentro del juego.
- Las cartas son CSS/SVG propios (ver `ui-spec.md`); no se usan ilustraciones oficiales.

## Desarrollo local

- `pnpm dev` levanta el Worker (8787) y Vite (5173, con proxy de `/api` y WebSockets).
- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`.
- `pnpm e2e`: partidas completas en Chromium; el navegador crea la sala y bots por WebSocket ocupan el resto de asientos. Incluye una recarga a mitad de ronda.
- `pnpm --filter @skullking/server smoke`: partida completa por WebSocket contra el Worker; con `BASE=<url>` contra un despliegue.
