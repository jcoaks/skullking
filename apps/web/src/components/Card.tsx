import { type Card as CardData, cardLabel, type TigressChoice } from '@skullking/engine';
import { useState } from 'react';

const ICONS: Record<string, string> = {
  parrot:
    'M6 21c0-7 2-13 8-15 3-1 5 1 5 3l2 1-2 1c0 6-5 10-10 10z M14 9h.01 M10 21l-1 2 M13 21l1 2',
  chest: 'M4 11a8 6 0 0 1 16 0v9H4z M4 15h16 M12 13v4',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14',
  jolly: 'M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14z M9 11h.01 M15 11h.01 M10 16v4 M14 16v4',
  pirate: 'M5 5l14 14 M19 5L5 19 M4 9l5-5 M20 9l-5-5',
  tigress:
    'M4 4l4 3h8l4-3v8a8 8 0 0 1-16 0z M9 12h.01 M15 12h.01 M10 16l2 1 2-1 M12 17v2 M8 8l1 2 M16 8l-1 2',
  skullking: 'M4 19h16 M4.5 16L3 7l5 4 4-7 4 7 5-4-1.5 9z',
  mermaid: 'M3 9c3-3 6 3 9 0s6 3 9 0 M3 15c3-3 6 3 9 0s6 3 9 0',
  escape: 'M5 21V4 M5 5h12l-3 4 3 4H5',
  loot: 'M6 4h12l4 6-10 11L2 10z M2 10h20 M9 4l-2 6 5 11 5-11-2-6',
  kraken:
    'M6 12V9a6 6 0 0 1 12 0v3 M6 12c0 4-1 6-3 8 M10 14c0 3 0 5-2 7 M14 14c0 3 0 5 2 7 M18 12c0 4 1 6 3 8 M10 9h.01 M14 9h.01',
  whale: 'M2 14c0-4 3-7 8-7 6 0 11 2 12 6-3 5-14 6-20 1z M18 7c1-2 3-3 4-3-1 2-1 4-1 5 M8 11h.01',
};

/** Illustration of a character card, framed by the colour of its kind (`apps/web/public/art`). */
const PORTRAITS: Record<string, string> = {
  skullking: 'cartas/skullking.webp',
  tigress: 'cartas/tigresa.webp',
  escape: 'cartas/huida.webp',
};

/** Emblem drawn in the centre of a number card. */
const EMBLEMS: Record<string, string> = {
  parrot: 'palos/loros.png',
  chest: 'palos/cofres.png',
  map: 'palos/mapas.png',
  jolly: 'palos/jolly.png',
};

function portraitOf(card: CardData): string | undefined {
  if (card.kind === 'pirate') return `cartas/pirata-${card.pirate}.webp`;
  // The two mermaids have their own art.
  if (card.kind === 'mermaid')
    return card.id.endsWith('-2') ? 'cartas/sirena-b.webp' : 'cartas/sirena-a.webp';
  return PORTRAITS[card.kind];
}

const art = (path: string) => `/art/${path}`;

export function cardClass(card: CardData): string {
  return card.kind === 'suit' ? `k-${card.suit}` : `k-${card.kind}`;
}

function iconPath(card: CardData): string {
  return ICONS[card.kind === 'suit' ? card.suit : card.kind] ?? '';
}

const PIRATE_NAMES: Record<string, string> = {
  rosie: 'Rosie',
  bendt: 'Bendt',
  rascal: 'Rascal',
  juanita: 'Juanita',
  harry: 'Harry',
};

function caption(card: CardData): string {
  if (card.kind === 'suit') return cardLabel(card).replace(/ \d+$/, '');
  if (card.kind === 'pirate') return PIRATE_NAMES[card.pirate] ?? 'Pirata';
  return cardLabel(card);
}

export function Card({
  card,
  small = false,
  tigressAs,
}: {
  card: CardData;
  small?: boolean;
  tigressAs?: TigressChoice;
}) {
  // A missing or broken image falls back to the stroke icon, so the card always reads.
  const [broken, setBroken] = useState(false);
  const portrait = broken ? undefined : portraitOf(card);
  const emblem = broken || card.kind !== 'suit' ? undefined : EMBLEMS[card.suit];
  return (
    <div
      className={`carta ${cardClass(card)}${small ? ' chica' : ''}${portrait ? ' con-arte' : ''}`}
      role="img"
      aria-label={`${cardLabel(card)}${tigressAs ? (tigressAs === 'pirate' ? ', como Pirata' : ', como Huida') : ''}`}
    >
      {portrait && (
        <div className="ventana" aria-hidden="true">
          <img src={art(portrait)} alt="" draggable={false} onError={() => setBroken(true)} />
        </div>
      )}
      <div className="big" aria-hidden="true">
        {card.kind === 'suit' ? card.rank : ''}
      </div>
      {emblem ? (
        <img
          className="emb"
          src={art(emblem)}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setBroken(true)}
        />
      ) : (
        !portrait && (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={iconPath(card)} />
          </svg>
        )
      )}
      <div className="et" aria-hidden="true">
        {caption(card)}
      </div>
    </div>
  );
}

export function CardBack() {
  return (
    <div className="carta k-back" role="img" aria-label="Carta boca abajo">
      <svg viewBox="0 0 24 24" style={{ width: 52, height: 52 }} aria-hidden="true">
        <path d={ICONS.jolly} />
      </svg>
    </div>
  );
}
