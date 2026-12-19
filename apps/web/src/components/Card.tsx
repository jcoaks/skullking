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
    'M5.2 8.5L4.5 3.5l4 2.3h7l4-2.3-.7 5c1 1.3 1.6 2.9 1.6 4.6 0 4.7-3.8 8-8.4 8s-8.4-3.3-8.4-8c0-1.7.6-3.3 1.6-4.6z M9 11.8h.01 M15 11.8h.01 M10.8 15h2.4L12 16.4z M12 16.4v1.2 M10.2 18c1 .7 2.6.7 3.6 0 M12 6v2.6 M9.6 6.6l.8 2.2 M14.4 6.6l-.8 2.2 M3.8 12.6l2.8.4 M4.3 15.3l2.6-.9 M20.2 12.6l-2.8.4 M19.7 15.3l-2.6-.9',
  skullking: 'M4 19h16 M4.5 16L3 7l5 4 4-7 4 7 5-4-1.5 9z',
  mermaid: 'M3 9c3-3 6 3 9 0s6 3 9 0 M3 15c3-3 6 3 9 0s6 3 9 0',
  escape: 'M5 21V4 M5 5h12l-3 4 3 4H5',
  loot: 'M6 4h12l4 6-10 11L2 10z M2 10h20 M9 4l-2 6 5 11 5-11-2-6',
  kraken:
    'M6 12V9a6 6 0 0 1 12 0v3 M6 12c0 4-1 6-3 8 M10 14c0 3 0 5-2 7 M14 14c0 3 0 5 2 7 M18 12c0 4 1 6 3 8 M10 9h.01 M14 9h.01',
  whale:
    'M2 13.5C2 9.8 4.8 8 9 8h4.5c2.6 0 4.3 1.4 5 3.4L19 13c-.9 2.4-3.4 4-7 4H6.2C3.8 17 2 15.6 2 13.5z M18.6 12.2c.7-1.6 1.9-2.8 3.4-3.2-.2 1.5-.8 2.7-1.6 3.6.8.7 1.4 1.8 1.6 3.2-1.5-.3-2.7-1.4-3.4-2.6 M6 11.2h.01 M3 14.6h4 M7.5 8V6 M7.5 6C7 4.6 6 3.8 5 3.6 M7.5 6c.5-1.4 1.5-2.2 2.5-2.4',
};

/** Illustration of a character card, framed by the colour of its kind (`apps/web/public/art`). */
const PORTRAITS: Record<string, string> = {
  skullking: 'cartas/skullking.webp',
  tigress: 'cartas/tigresa.webp',
  escape: 'cartas/huida.webp',
  kraken: 'cartas/kraken.webp',
  whale: 'cartas/ballena.webp',
};

/** Illustration of each suit, shared by its fourteen number cards. */
const SUIT_ART: Record<string, string> = {
  parrot: 'cartas/palo-loros.webp',
  chest: 'cartas/palo-cofres.webp',
  map: 'cartas/palo-mapas.webp',
  jolly: 'cartas/palo-jolly.webp',
};

function portraitOf(card: CardData): string | undefined {
  if (card.kind === 'suit') return SUIT_ART[card.suit];
  if (card.kind === 'pirate') return `cartas/pirata-${card.pirate}.webp`;
  // The two mermaids have their own art.
  if (card.kind === 'mermaid')
    return card.id.endsWith('-2') ? 'cartas/sirena-b.webp' : 'cartas/sirena-a.webp';
  if (card.kind === 'loot')
    return card.id.endsWith('-2') ? 'cartas/botin-b.webp' : 'cartas/botin-a.webp';
  return PORTRAITS[card.kind];
}

const art = (path: string) => `/art/${path}`;

/** The bonus printed in the corner of a card: what it is worth when its trick is won and the bid met. */
function bonusBadge(
  card: CardData,
  tigressAs?: TigressChoice,
): { text: string; title: string; white?: boolean } | null {
  if (card.kind === 'suit' && card.rank === 14) {
    const points = card.suit === 'jolly' ? 20 : 10;
    return { text: `+${points}`, title: `Bono de ${points} para quien gane la baza (si cumple)` };
  }
  switch (card.kind) {
    case 'pirate':
      return { text: '+20', title: '+20 por cada Sirena que capture (si cumple)' };
    case 'skullking':
      return { text: '+30', title: '+30 por cada Pirata que capture (si cumple)' };
    case 'mermaid':
      return { text: '+40', title: '+40 si captura al Skull King (si cumple)' };
    case 'tigress':
      // Played as a Pirate she earns its bonus; as an Escape she carries a blank white flag.
      if (tigressAs === 'pirate')
        return { text: '+20', title: 'Como Pirata: +20 por cada Sirena que capture (si cumple)' };
      if (tigressAs === 'escape') return { text: '', title: 'Como Huida', white: true };
      return null;
    case 'loot':
      return { text: '+20', title: 'Alianza: +20 a cada uno si ambos cumplen' };
    default:
      return null;
  }
}

export function cardClass(card: CardData): string {
  return card.kind === 'suit' ? `k-${card.suit}` : `k-${card.kind}`;
}

function iconPath(card: CardData): string {
  return ICONS[card.kind === 'suit' ? card.suit : card.kind] ?? '';
}

const PIRATE_NAMES: Record<string, string> = {
  rosie: "Rosie D'Laney",
  bendt: 'Bendt el Bandido',
  rascal: 'Bribón de Roatán',
  juanita: 'Juanita Jade',
  harry: 'Harry el Gigante',
};

function caption(card: CardData): string {
  if (card.kind === 'suit') return cardLabel(card).replace(/ \d+$/, '');
  if (card.kind === 'pirate') return PIRATE_NAMES[card.pirate] ?? 'Pirata';
  if (card.kind === 'whale') return 'Ballena'; // «Ballena Blanca» does not fit the name strip.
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
  const badge = bonusBadge(card, tigressAs);
  // Played as an Escape, the Tigress takes the Escape's white.
  const kindClass =
    card.kind === 'tigress' && tigressAs === 'escape' ? 'k-escape' : cardClass(card);
  const glyph = (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={iconPath(card)} />
    </svg>
  );
  return (
    <div
      className={`carta ${kindClass}${card.kind === 'suit' ? ' num' : ''}${small ? ' chica' : ''}`}
      role="img"
      aria-label={`${cardLabel(card)}${tigressAs ? (tigressAs === 'pirate' ? ', como Pirata' : ', como Huida') : ''}`}
    >
      <div className="ventana" aria-hidden="true">
        {portrait ? (
          <img
            className="retrato"
            src={art(portrait)}
            alt=""
            draggable={false}
            onError={() => setBroken(true)}
          />
        ) : (
          glyph
        )}
      </div>
      {card.kind === 'suit' ? (
        <span className="indice" aria-hidden="true">
          {card.rank}
        </span>
      ) : (
        // Characters carry only their name; the glyph stands in when the art is missing.
        !portrait && (
          <span className="indice" aria-hidden="true">
            {glyph}
          </span>
        )
      )}
      {card.kind === 'suit' && card.suit === 'jolly' && (
        <span className="triunfo" aria-hidden="true">
          Triunfo
        </span>
      )}
      {badge && (
        <span
          className={`bono${badge.white ? ' blanco' : ''}`}
          title={badge.title}
          aria-hidden="true"
        >
          {badge.text}
        </span>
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
