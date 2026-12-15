# Skull King Online: manual de juego

Juego de bazas con apuestas para 3 a 8 piratas (los bots ocupan asientos). Se juegan diez rondas. En cada una recibes una carta más que en la anterior, apuestas cuántas bazas vas a ganar y luego intentas ganar **exactamente** esas. Acertar da puntos; fallar los quita.

Fuente de verdad para el código: [`config/skullking-rules.json`](../config/skullking-rules.json). Si este manual y el JSON no coinciden, manda el JSON. Casos de prueba: [`config/skullking-test-vectors.json`](../config/skullking-test-vectors.json).

---

## Las cartas (70)

| Tipo                                                               | Cartas               | Qué hace                                                                 |
| ------------------------------------------------------------------ | -------------------- | ------------------------------------------------------------------------ |
| **Loros** (verde), **Cofres** (amarillo), **Mapas** (morado claro) | 1 a 14 cada uno (42) | Palos normales.                                                          |
| **Jolly Roger** (negro)                                            | 1 a 14 (14)          | Palo de triunfo: gana a los otros tres palos.                            |
| **Pirata**                                                         | 5                    | Gana a todas las cartas numeradas. Entre piratas gana el primero jugado. |
| **Tigresa**                                                        | 1                    | Al jugarla eliges: Pirata o Huida.                                       |
| **Skull King**                                                     | 1                    | Gana a los piratas y a los palos. Pierde contra la Sirena.               |
| **Sirena**                                                         | 2                    | Gana a los palos y al Skull King. Pierde contra los piratas.             |
| **Huida**                                                          | 5                    | Pierde contra todo.                                                      |

```cartas
parrot-9 chest-12 map-5 jolly-14 pirate-harry tigress skullking mermaid-1 escape-1
```

Todas las cartas comparten diseño: el **color del marco** dice el tipo, la esquina superior izquierda muestra el número (o el símbolo del tipo) y la superior derecha el bono que puede dar.

Con módulos opcionales (se activan en la sala): **Kraken**, **Ballena Blanca**, 2 **Botines** y poderes de los piratas. Están al final de este manual.

## Cada ronda

1. **Reparto.** En la ronda `r` cada jugador recibe `r` cartas. El repartidor rota a la izquierda. Con 8 jugadores el tope es 8 cartas (rondas 9 y 10); en general el tope es `⌊70 ÷ jugadores⌋`.
2. **Apuesta.** Cada uno elige en secreto cuántas bazas ganará, de 0 a `r`. Cuando todos han apostado, las apuestas se revelan a la vez. Hasta entonces se ve quién ya apostó, no cuánto.
3. **Bazas.** Abre el jugador a la izquierda del repartidor; después abre quien ganó la baza anterior. Cada uno juega una carta en sentido horario.
4. **Puntos.** Se puntúa al terminar las `r` bazas.

## Jugar una carta

### Palo de salida

El palo de salida lo fija la primera carta de la baza **que no sea Huida**:

- Si es una carta de palo, ese es el palo de salida (aunque entre medias se juegue alguna especial).
- Si es Pirata, Skull King, Sirena o Tigresa-pirata, **no hay palo de salida** en esa baza y todos juegan lo que quieran.
- Si abre una Huida, se espera: la siguiente carta que no sea Huida decide.

### Obligación de seguir

- Si hay palo de salida y tienes una carta de ese palo, debes jugar **una carta de ese palo o una especial**.
- Si no tienes ese palo, juegas lo que quieras, incluido el Jolly Roger.
- Si tienes el palo de salida **no puedes** jugar Jolly Roger (salvo que el Jolly Roger sea el palo de salida).
- Las cartas especiales se pueden jugar siempre.

El juego te atenúa las cartas ilegales y te dice por qué.

## Quién gana la baza

Aplica la primera que se cumpla:

| #   | Situación                                        | Gana                        |
| --- | ------------------------------------------------ | --------------------------- |
| 1   | Hay **Sirena y Skull King** (con o sin Pirata)   | La primera **Sirena**       |
| 2   | Hay **Skull King** (sin Sirena)                  | El **Skull King**           |
| 3   | Hay algún **Pirata** (sin Skull King)            | El **primer Pirata** jugado |
| 4   | Hay alguna **Sirena** (sin Pirata ni Skull King) | La **primera Sirena**       |
| 5   | Hay **Jolly Roger**                              | El Jolly Roger más alto     |
| 6   | Hay cartas del palo de salida                    | La más alta de ese palo     |
| 7   | Solo hay Huidas                                  | La **primera** Huida jugada |

Las cartas de otros palos nunca ganan. La Tigresa cuenta como Pirata o como Huida, según lo que eligieras al jugarla.

## Puntuación

| Resultado                       | Puntos                              |
| ------------------------------- | ----------------------------------- |
| Aciertas una apuesta de 1 o más | **+20 por baza apostada**           |
| Aciertas una apuesta de 0       | **+10 × número de ronda**           |
| Fallas (por arriba o por abajo) | **−10 por cada baza de diferencia** |
| Fallas una apuesta de 0         | **−10 × número de ronda**           |

Ejemplos: apostar 3 y ganar 3 = **+60**. Apostar 2 y ganar 4 = **−20**. Apostar 0 en la ronda 7 y no ganar ninguna = **+70**. Apostar 0 en la ronda 9 y ganar 2 = **−90**.

### Bonos (solo si aciertas tu apuesta; si fallas, los pierdes)

Los bonos son de quien gana la baza, sin importar quién jugó la carta capturada.

| Bono                                                                   | Puntos |
| ---------------------------------------------------------------------- | ------ |
| Cada **14** de Loros, Cofres o Mapas en tus bazas                      | +10    |
| El **14 de Jolly Roger** en tus bazas                                  | +20    |
| Pirata captura una **Sirena** (por Sirena)                             | +20    |
| Skull King captura un **Pirata** (por Pirata, Tigresa-pirata incluida) | +30    |
| Sirena captura al **Skull King**                                       | +40    |

Cuando hay Sirena y Skull King en la misma baza, gana la Sirena y solo se cobra el +40 (no el +30 ni el +20).

## Fin de la partida

Tras la ronda 10 gana quien tenga más puntos. Los puntos pueden ser negativos. Si hay empate, la victoria es compartida.

---

## Ejemplos de bazas

Cada fila es una baza, en el orden en que se jugaron las cartas. La marcada con **Gana** se lleva la baza.

```cartas
parrot-7 parrot-12! parrot-3 | Gana el **12**: el más alto del palo de salida (Loros).
parrot-7 jolly-2! parrot-14 | Gana el **Jolly Roger 2**: el triunfo vence a los otros palos. El 14 de Loros da +10 al ganador.
pirate-rosie! jolly-14 parrot-3 | Gana el **Pirata**, y el 14 de Jolly Roger le da +20.
mermaid-1! skullking pirate-bendt | **Gana la Sirena**, porque hay Skull King: +40.
skullking! pirate-harry tigress:pirate | Gana el **Skull King**: +30 por cada Pirata (la Tigresa cuenta como Pirata), +60.
escape-1! escape-2 escape-3 | Solo hay Huidas: gana la **primera**.
escape-1 parrot-3 parrot-9! | Gana el **9**: la Huida no fija palo, así que Loros es el palo de salida.
chest-14 pirate-juanita skullking mermaid-2! | Gana la **Sirena**: +40 por el Skull King y +10 por el 14.
map-10 tigress:escape map-4 jolly-1! | Gana el **Jolly Roger 1** (quien lo jugó no tenía Mapas). La Tigresa jugada como Huida no gana nada.
```

---

## Módulos opcionales

Se activan al crear la sala. No cambian las reglas anteriores salvo lo que se indica.

### Kraken y Ballena Blanca (+2 cartas)

- **Kraken:** destruye la baza. Nadie la gana, ni cuenta ni da bonos. Abre la siguiente quien la habría ganado sin el Kraken. Por eso puede haber menos bazas ganadas que cartas repartidas.
- **Ballena Blanca:** las cartas especiales se anulan y los palos dejan de importar. Gana el número más alto de cualquier color; en empate, el primero jugado. Si solo hay especiales, la baza se descarta y abre quien jugó la Ballena.
- Si salen las dos en la misma baza, cuenta la que se jugó **después**.
- Con cualquiera de las dos abriendo, no hay palo de salida.

```cartas
parrot-12 kraken pirate-rascal | **Kraken:** nadie gana la baza. Abre la siguiente quien jugó el Pirata, que la habría ganado.
skullking chest-9! whale parrot-4 | **Ballena Blanca:** las especiales no cuentan y gana el número más alto, el **9 de Cofres**.
```

### Botín (+2 cartas)

Funciona como una Huida. Si **otro** jugador gana la baza donde jugaste un Botín, forman alianza: si **ambos** aciertan su apuesta, cada uno gana **+20**. Si el Botín gana la baza (solo Huidas), no hay alianza.

```cartas
loot-1 parrot-6! parrot-2 | Quien jugó el **Botín** y quien ganó con el 6 quedan aliados: +20 a cada uno si los dos aciertan su apuesta.
```

### Poderes de los piratas

Cada Pirata tiene un poder que se activa **solo si gana la baza** (no si lo capturan). Se usa en el acto y no pasa a la ronda siguiente. Salvo Harry, no se pueden usar en la última baza.

```cartas
pirate-rosie pirate-bendt pirate-rascal pirate-juanita pirate-harry
```

| Pirata           | Poder                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Rosie D'Laney    | Eliges quién abre la siguiente baza (tú incluido).                                          |
| Bendt el Bandido | Robas 2 cartas del mazo sobrante y descartas 2 de tu mano.                                  |
| Rascal de Roatán | Apuesta lateral de 0, 10 o 20 puntos: ganas esos puntos si aciertas, los pierdes si fallas. |
| Juanita Jade     | Ves en privado las cartas que no se repartieron.                                            |
| Harry el Gigante | Subes o bajas tu apuesta en 1. También puede usarse tras la última baza.                    |

---

## Consejos

- No apuestes por tus mejores cartas: apuesta por la mano completa. Los jugadores nuevos casi siempre apuestan de más.
- Las Huidas protegen un 0. Una Huida y un Pirata bien guardados suelen valer más que un 14.
- Cuenta las especiales que ya salieron: hay 5 piratas, 2 sirenas y un solo Skull King.
- Guarda la Sirena para el Skull King: +40 es el mayor bono del juego.

## Referencia rápida

```
Ronda r: r cartas · apostar 0..r a la vez · seguir palo (las especiales, siempre)
Baza: Sirena+SK → Sirena · SK · primer Pirata · primera Sirena · Jolly alto · palo alto · primera Huida
Acierto: 20×apuesta · Cero: 10×ronda · Fallo: −10 por diferencia · Cero fallado: −10×ronda
Bonos (si aciertas): 14 +10 (Jolly +20) · Pirata/Sirena +20 · SK/Pirata +30 · Sirena/SK +40
```

<sub>Skull King es un juego de Grandpa Beck's Games. Este es un proyecto de fans para jugar entre amigos.</sub>
