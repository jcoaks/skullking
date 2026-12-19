# Plan de trabajo y decisiones

## Hitos

Cada hito termina con pruebas verdes. Orden pensado para tener partida jugable lo antes posible y dejar los módulos para el final.

| Hito                    | Entrega                                                                                                      | Criterio de salida                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0** Documentación    | Reglas, vectores, manual, stack, interfaz, prototipo (este repositorio)                                      | Los 58 vectores pasan contra un resolvedor de referencia. **Hecho.**                                                                                                                                                              |
| **M1** Scaffold         | Monorepo pnpm, Biome, tsconfig base, `@skullking/engine`, `protocol`, `server`, `web` vacíos con scripts; CI | `pnpm lint typecheck test build` verde en CI. **Hecho.**                                                                                                                                                                          |
| **M2** Motor base       | Mazo, reparto, apuestas, `legalCards`, `resolveTrick`, `scoreRound`, `viewFor`, fases                        | Todos los vectores de `config/skullking-test-vectors.json` sin módulos; simulación de 3 a 8 jugadores con invariantes. **Hecho** (sin poderes de piratas, que son de M6; Kraken, Ballena y Botín ya funcionan en bazas y reparto) |
| **M3** Sala y protocolo | Esquemas Zod, `room-core`, Durable Object, API, reconexión, pausa, limpieza                                  | `smoke` juega una partida completa por WebSocket (con desconexión) **Hecho** (`pnpm --filter @skullking/server smoke`).                                                                                                           |
| **M4** Web jugable      | Inicio, sala, apuesta, mesa, Tigresa, hoja de puntos, marcador, final, reglas                                | Una persona juega una partida completa en Chromium **Hecho.**                                                                                                                                                                     |
| **M5** Bots y pulido    | Bots, Bitácora, temporizadores, animaciones, móvil, accesibilidad                                            | `pnpm e2e`: partidas con bots de 3 y 8 jugadores, con recarga a mitad de ronda **Hecho** (`pnpm e2e`; la partida de 8 usa 5 jugadores por WebSocket y 2 bots para que no dure minutos).                                           |
| **M6** Módulos          | Kraken y Ballena, Botín, poderes de piratas                                                                  | Vectores de módulos pasan; pantallas 12 y 13 **Hecho.**                                                                                                                                                                           |
| **M7** Despliegue       | Worker + web en Cloudflare, dominio, CI de despliegue                                                        | `smoke` con `BASE=<url>` verde; ver [`deploy-cloudflare.md`](deploy-cloudflare.md) **Preparado, sin desplegar**: `wrangler deploy --dry-run` pasa. Falta la autorización y la cuenta de Cloudflare.                               |

El despliegue se puede adelantar a después de M3 (con una página mínima) para validar Durable Objects y WebSockets en producción pronto.

## Decisiones tomadas

| Id   | Decisión                                                                     | Motivo                                                            |
| ---- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| D-00 | Juego base de 70 cartas, 3 a 8 asientos; módulos opcionales                  | Es la edición vigente; los módulos no estorban la primera versión |
| D-01 | Puntuación del cero: `10 × número de ronda`                                  | Reglamento original y BGA                                         |
| D-03 | Con 8 jugadores el tope es `⌊mazo ÷ jugadores⌋` cartas en las rondas grandes | Con 70 cartas, 8 × 10 no cabe                                     |
| D-05 | Empate final: victoria compartida                                            | Como en Board Game Arena; evita rondas extra                      |
| D-06 | Apuestas simultáneas y ocultas                                               | Es la dinámica del juego físico («¡Yo-ho-ho!»)                    |

## Decisiones de implementación

| Id   | Decisión                                                                                                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I-01 | `applyAction` recibe el generador aleatorio como parámetro (el servidor usa `crypto.getRandomValues`). No hay semilla guardada en el estado: una semilla de 32 bits se podría adivinar por fuerza bruta y revelar manos ajenas. |
| I-02 | Una Tigresa jugada como Pirata no tiene poder individual. Bendt y Juanita no están disponibles cuando no sobran cartas sin repartir (p. ej. 7 jugadores en la ronda 10).                                                        |
| I-03 | Quien abandona una partida en curso se convierte en bot; el anfitrión pasa a otro humano. Con una desconexión la partida se pausa y el anfitrión puede terminarla a los 120 s.                                                  |
| I-04 | El token de asiento se guarda tal cual en el almacenamiento del Durable Object (no es accesible desde fuera). No se guarda su hash.                                                                                             |
| I-05 | La alianza de Botín paga +20 a cada socio si ambos cumplen, también con apuesta 0 (cambiado el 2026-12-19; antes no se pagaba con 0).                                                                                           |
| I-06 | La CI no ejecuta `pnpm e2e` (necesita Chromium y varios minutos); se lanza a mano antes de desplegar.                                                                                                                           |

## Decisiones abiertas

| Id   | Pregunta                                                                                             | Recomendación                                                                                                                                                            | Efecto si cambia                                         |
| ---- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| D-02 | Si abre una Huida y luego un personaje (Pirata, Sirena…), ¿el siguiente palo fija el palo de salida? | No: la primera carta que no es Huida decide, y un personaje deja la baza sin palo de salida                                                                              | Solo cambia `legalCards`. Vector L07                     |
| D-04 | ¿Modo de 2 jugadores con el Fantasma de Barbagris?                                                   | Fuera de v1; se juega con 2 humanos + 1 bot                                                                                                                              | Añade un asiento automático que juega 2.º. Nuevo hito    |
| D-07 | ¿Se cuenta la Tigresa-pirata en el +30 del Skull King?                                               | Sí (es un Pirata mientras está jugada así)                                                                                                                               | Un caso del vector T08                                   |
| D-08 | Nombre público y arte                                                                                | Mantener «Skull King Online» como proyecto de fans entre amigos, con arte propio. Si se publica a más gente, hay que pedir permiso a Grandpa Beck's o renombrar el juego | Cadena de texto en la UI y el README; el motor no cambia |
| D-09 | ¿Puede jugarse con 2 humanos sin bots?                                                               | No (mínimo 3 asientos)                                                                                                                                                   | `players.minSeats`                                       |
| D-10 | Poder de Rascal: ¿se permite apostar 0?                                                              | Sí (versión BGA); la oficial dice 10 o 20                                                                                                                                | Solo módulo `pirate_powers`                              |

## Riesgos

| Riesgo                                              | Mitigación                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Reglas ambiguas del reglamento (D-02, D-07)         | Vectores con `id` propio; si cambia la decisión se cambia el vector y el motor                         |
| Dos fuentes de verdad (manual y JSON)               | El JSON manda; el motor lee el JSON en las pruebas y el manual se revisa en cada hito                  |
| Latencia y pérdida de conexión en medio de una baza | Estado persistido en el Durable Object; pausa automática; reconexión al mismo asiento                  |
| Jugadores que no responden                          | Temporizadores opcionales y jugada automática con el bot                                               |
| Costes en Cloudflare                                | Hibernación de WebSockets; sala se borra a las 6 h; revisar límites del plan antes de abrir al público |
