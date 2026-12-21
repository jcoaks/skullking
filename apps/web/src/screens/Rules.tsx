import { buildDeck, type Card as CardData, parseCard, type TigressChoice } from '@skullking/engine';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import manual from '../../../../docs/manual.md?raw';
import { Card } from '../components/Card';
import { Shell } from '../components/Shell';
import { inline, renderMarkdown } from '../lib/markdown';

/**
 * ```cartas blocks of the manual, one example per line: `parrot-7 parrot-12! parrot-3 | text`.
 * `!` marks the card that wins, `tigress:pirate` / `tigress:escape` the Tigress choice.
 * A line without text is a plain row of cards.
 */
type Zoomed = { id: string; tigressAs?: TigressChoice | undefined };

function cardExamples(lines: string[], key: string, onZoom: (z: Zoomed) => void): ReactNode {
  return (
    <div className="ejemplos" key={key}>
      {lines
        .filter((l) => l.trim())
        .map((line, n) => {
          const [ids = '', text] = line.split('|');
          const k = `${key}-${n}`;
          return (
            <div className={`ejemplo${text ? '' : ' solo'}`} key={k}>
              <div className="ej-cartas">
                {ids
                  .trim()
                  .split(/\s+/)
                  .map((token, c) => {
                    const wins = token.endsWith('!');
                    const [id = '', as] = token.replace(/!$/, '').split(':');
                    const tigressAs = as as TigressChoice | undefined;
                    return (
                      <figure className={`ej-carta${wins ? ' gana' : ''}`} key={`${k}-${c}`}>
                        <button
                          type="button"
                          className="ampliar"
                          aria-label="Ver la carta en grande"
                          onClick={() => onZoom({ id, tigressAs })}
                        >
                          <Card card={parseCard(id)} small {...(tigressAs ? { tigressAs } : {})} />
                        </button>
                        {(wins || tigressAs) && (
                          <figcaption>
                            {wins ? 'Gana' : tigressAs === 'pirate' ? 'como Pirata' : 'como Huida'}
                          </figcaption>
                        )}
                      </figure>
                    );
                  })}
              </div>
              {text && <p>{inline(text.trim(), k)}</p>}
            </div>
          );
        })}
    </div>
  );
}

/** The card at full size over a dimmed page; a click anywhere or Escape closes it. */
function CardZoom({ zoomed, onClose }: { zoomed: Zoomed; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <button type="button" className="velo zoom-carta" aria-label="Cerrar" onClick={onClose}>
      <Card
        card={parseCard(zoomed.id)}
        {...(zoomed.tigressAs ? { tigressAs: zoomed.tigressAs } : {})}
      />
    </button>
  );
}

const FULL_DECK = buildDeck(['kraken_whale', 'loot']);

/** Every card of the deck, repeated ones included, grouped as the manual explains them. */
const DECK_GROUPS: { title: string; note?: string; cards: Zoomed[] }[] = [
  ...(
    [
      ['parrot', 'Loros'],
      ['chest', 'Cofres'],
      ['map', 'Mapas'],
      ['jolly', 'Jolly Roger · triunfo'],
    ] as const
  ).map(([suit, title]) => ({
    title: `${title} (14)`,
    cards: FULL_DECK.filter((c) => c.kind === 'suit' && c.suit === suit),
  })),
  ...(
    [
      [['pirate'], 'Piratas (5)'],
      [['tigress', 'skullking'], 'Tigresa y Skull King'],
      [['mermaid'], 'Sirenas (2)'],
      [['escape'], 'Huidas (5)'],
    ] as const
  ).map(([kinds, title]) => ({
    title,
    cards: FULL_DECK.filter((c) => (kinds as readonly string[]).includes(c.kind)),
  })),
  {
    title: 'Tigresa según cómo se juegue',
    note: 'No son cartas aparte: es la misma Tigresa.',
    cards: [
      { id: 'tigress', tigressAs: 'pirate' },
      { id: 'tigress', tigressAs: 'escape' },
    ],
  },
  {
    title: 'Módulo Kraken y Ballena Blanca (2)',
    cards: FULL_DECK.filter((c) => c.kind === 'kraken' || c.kind === 'whale'),
  },
  { title: 'Módulo Botín (2)', cards: FULL_DECK.filter((c) => c.kind === 'loot') },
];

export function Deck() {
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  return (
    <Shell
      right={
        <Link className="btn sec peq" to="/reglas">
          Volver a las reglas
        </Link>
      }
    >
      <main className="principal">
        <article className="panel reglas mazo">
          <h1>El mazo completo</h1>
          <p>
            {FULL_DECK.length} cartas: las 70 del juego base más el Kraken, la Ballena Blanca y los
            2 Botines, que solo entran si activas su módulo en la sala. Toca una carta para verla en
            grande.
          </p>
          {DECK_GROUPS.map((g) => (
            <section key={g.title}>
              <h2>{g.title}</h2>
              {g.note && <p>{g.note}</p>}
              <div className="mazo-cartas">
                {g.cards.map((c: Zoomed | CardData, n) => (
                  <button
                    type="button"
                    className="ampliar"
                    key={`${c.id}-${n}`}
                    aria-label="Ver la carta en grande"
                    onClick={() =>
                      setZoomed({ id: c.id, tigressAs: 'tigressAs' in c ? c.tigressAs : undefined })
                    }
                  >
                    <Card
                      card={parseCard(c.id)}
                      small
                      {...('tigressAs' in c && c.tigressAs ? { tigressAs: c.tigressAs } : {})}
                    />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </article>
      </main>
      {zoomed && <CardZoom zoomed={zoomed} onClose={() => setZoomed(null)} />}
    </Shell>
  );
}

export function Rules() {
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  return (
    <Shell
      right={
        <Link className="btn sec peq" to="/">
          Volver
        </Link>
      }
    >
      <main className="principal">
        <article className="panel reglas">
          {renderMarkdown(manual, {
            cartas: (lines, key) => cardExamples(lines, key, setZoomed),
            mazo: (_, key) => (
              <p className="ver-mazo" key={key}>
                <Link className="btn sec" to="/reglas/mazo">
                  Ver el mazo completo ({FULL_DECK.length} cartas)
                </Link>
              </p>
            ),
          })}
        </article>
      </main>
      {zoomed && <CardZoom zoomed={zoomed} onClose={() => setZoomed(null)} />}
    </Shell>
  );
}
