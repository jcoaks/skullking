import { parseCard, type TigressChoice } from '@skullking/engine';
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
          })}
        </article>
      </main>
      {zoomed && <CardZoom zoomed={zoomed} onClose={() => setZoomed(null)} />}
    </Shell>
  );
}
