# Skull King Online: especificación de interfaz

Referencia visual y de comportamiento. Reglas: `config/skullking-rules.json`. Prototipo: [`prototype/propuesta.html`](prototype/propuesta.html) (captura de la mesa: [`prototype/mesa.png`](prototype/mesa.png)). Para verlo, sirve la carpeta (`python3 -m http.server -d docs/prototype`); algunos navegadores bloquean `file:`.

## Dirección visual: «Carta náutica»

Estilo «carta náutica» (pergamino, tinta, lacre): tokens y componentes en `apps/web/src/styles.css`, referencia visual en `docs/prototype/`. Los textos, nombres y palos son los de Skull King.

- Pergamino con grano de papel, paneles con marco de doble línea, sombras duras desplazadas (sin degradados brillantes, píldoras ni sombras difusas) y rojo lacre como único acento.
- El tapete verde mar oscuro (con línea punteada y rosa de los vientos) es la superficie de juego.
- Tipografía autoalojada (SIL OFL, en `docs/prototype/fuentes/`): Grenze Gotisch para títulos y cifras, Alegreya para texto, Alegreya SC para botones y etiquetas.
- Cartas de 96 × 136 px dibujadas con CSS/SVG propios, con icono de trazo. Sin ilustraciones oficiales del juego.
- Color y forma van juntos (accesibilidad): cada palo y cada especial tiene color, icono y rótulo.

### Tokens

| Token                                | Valor                             | Uso                                    |
| ------------------------------------ | --------------------------------- | -------------------------------------- |
| `pergamino` / `papel` / `papelClaro` | `#E6D5AE` / `#EFE2C2` / `#F7EDD2` | Fondo / paneles / campos y chips       |
| `tinta` / `apagado`                  | `#2A1D12` / `#5C4A33`             | Texto y bordes / texto secundario      |
| `lacre`                              | `#8E2018`                         | Acción principal, turno activo, puntos |
| `verdeAcierto`                       | `#1F6B4F`                         | Apuesta cumplida                       |
| `tapete`                             | `#1D3336`                         | Superficie de juego                    |
| `laton`                              | `#E3B84F`                         | Baza ganadora, Jolly Roger             |

Palos y especiales (fondo de carta): Loros `#25695C`, Cofres `#B4421C`, Mapas `#27466B`, Jolly Roger `#17130F` (símbolo latón), Pirata `#5E1414`, Tigresa `#8C5A2B`, Skull King `#D2A038`, Sirena `#9CCFC4`, Huida `#F4E9CC`, Botín `#E3B84F`, Kraken `#3A2A55`, Ballena Blanca `#DCE6E4`.

Los iconos del prototipo son SVG de trazo propio (sin emojis).

## Decisiones

- Escritorio y móvil con la misma mesa; la mano va abajo (abanico en escritorio, fila compacta en móvil). En móvil, un toque elige la carta y un segundo toque la juega.
- **El triunfo es siempre el Jolly Roger.** No hay carta de triunfo que voltear; la cabecera lo recuerda.
- Las cartas ilegales se atenúan y, al pasar el cursor o mantener pulsado, explican la razón («Tienes Loros: debes seguir el palo o jugar una especial»). El servidor decide qué es legal; el cliente solo lo muestra.
- La Tigresa abre un selector Pirata/Huida antes de jugarse. La elección queda visible en la mesa como un distintivo en la carta.
- Las apuestas se revelan a la vez con una animación breve sobre los asientos.
- Sin chat de texto. Los bots comentan en la Bitácora (solo lectura).
- Botones de al menos 44 px. Respeta `prefers-reduced-motion`.
- Todo en español.

## Pantallas

| #   | Pantalla                   | Notas                                                                                                                   |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | Inicio                     | Nombre; crear sala o unirse con código.                                                                                 |
| 2   | Unirse por enlace          | Solo pide el nombre.                                                                                                    |
| 3   | Errores al entrar          | Código inválido, sala inexistente, llena (8), partida empezada (permite retomar asiento).                               |
| 4   | Sala de espera             | Código y enlace, jugadores, bots, módulos, temporizadores, empezar (mínimo 3 asientos).                                 |
| 5   | Reparto                    | Interludio: «Ronda r · r cartas».                                                                                       |
| 6   | Apuesta                    | Mano visible, selector 0..r, quién ya apostó (✓), cuenta atrás opcional.                                                |
| 7   | Revelación de apuestas     | Todas aparecen a la vez en los asientos.                                                                                |
| 8   | Mesa · tu turno            | Cartas legales elevadas, las ilegales al 40 %; palo de salida indicado.                                                 |
| 9   | Mesa · esperando           | Quién juega; baza en curso al centro.                                                                                   |
| 10  | Elegir Tigresa             | Pirata o Huida.                                                                                                         |
| 11  | Baza resuelta              | La carta ganadora se destaca; la baza va al ganador. Bonos que se están acumulando, ocultos hasta el final de la ronda. |
| 12  | Baza destruida             | Solo con Kraken o Ballena: efecto propio.                                                                               |
| 13  | Poder de pirata            | Solo con el módulo: selector según el pirata.                                                                           |
| 14  | Hoja de puntos de la ronda | Apuesta, bazas, base, bonos, total; los bonos perdidos se tachan. Cuenta atrás: a los 60 s sigue sola.                  |
| 15  | Marcador completo          | Tabla jugadores × 10 rondas, desde la cabecera.                                                                         |
| 16  | Final                      | Clasificación, ganador o ganadores, mejores momentos (más apuestas exactas, mayor puntuación de una ronda).             |
| 17  | Reglas                     | Manual dentro del juego (`/reglas`).                                                                                    |
| 18  | Desconexiones              | Pausa por un jugador, por el anfitrión o por tu conexión.                                                               |
| 19  | Abandonar                  | Confirmación.                                                                                                           |

## Asiento

Avatar con iniciales, nombre, bazas ganadas, apuesta (o ✓ mientras se apuesta), insignia de repartidor (R), anillo lacre en el turno, icono de bot.

## Mano y cartas

- Ancho mínimo de carta táctil: 56 px en móvil, 96 px en escritorio.
- Número en la esquina superior izquierda y el palo con icono en el centro; la esquina inferior repite el palo girado.
- Cartas especiales con nombre debajo del icono.
- Orden de la mano: por palo (Loros, Cofres, Mapas, Jolly Roger), números ascendentes, y las especiales al final. El jugador puede reordenar arrastrando (v1.1).
