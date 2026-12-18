import type { Card as CardData, TigressChoice } from '@skullking/engine';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';
import { Card } from './Card';

/** A card on its way from your hand to the table: where it started, on screen. */
export type Flight = {
  card: CardData;
  tigressAs?: TigressChoice;
  from: { left: number; top: number; width: number; height: number };
};

const GROW_S = 0.32;
const HOLD_MS = 520;
const LAND_S = 0.34;
/** How long to wait for the played card to show up on the table before giving up on the landing. */
const WAIT_MS = 700;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The table's spot for a played card, once the server has put it there. */
function landingSpot(cardId: string): Promise<DOMRect | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    const look = () => {
      const el = document.querySelector(`[data-jugada="${CSS.escape(cardId)}"] .marco`);
      if (el) return resolve(el.getBoundingClientRect());
      if (performance.now() - start > WAIT_MS) return resolve(null);
      requestAnimationFrame(look);
    };
    look();
  });
}

/**
 * Your played card leaves the hand, grows in the middle of the screen so everyone sees it big, and
 * settles on its spot on the table. Purely visual: the play is already sent. While it flies, the
 * table hides its own copy of the card (see `flying` in Felt) so there is only one.
 */
export function CardFlight({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();

  useEffect(() => {
    let cancelled = false;
    const { from } = flight;
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    (async () => {
      if (!reduce) {
        const scale = Math.min(2.8, (window.innerHeight * 0.5) / from.height);
        // Over the middle of the table when it is on screen, else the middle of the window.
        const felt = document.querySelector('.jugadas')?.getBoundingClientRect();
        const onScreen = felt && felt.width > 0 && felt.top > 0 && felt.bottom < window.innerHeight;
        const tx = onScreen ? felt.left + felt.width / 2 : window.innerWidth / 2;
        const ty = onScreen ? felt.top + felt.height / 2 : window.innerHeight / 2;
        await animate(
          scope.current,
          {
            x: tx - cx,
            y: ty - cy,
            scale,
            rotate: [0, -3, 0],
          },
          { duration: GROW_S, ease: [0.2, 0.8, 0.3, 1] },
        );
        await sleep(HOLD_MS);
      }
      if (cancelled) return;
      const spot = await landingSpot(flight.card.id);
      if (cancelled) return;
      if (spot && !reduce) {
        await animate(
          scope.current,
          {
            x: spot.left + spot.width / 2 - cx,
            y: spot.top + spot.height / 2 - cy,
            scale: spot.width / from.width,
          },
          { duration: LAND_S, ease: [0.5, 0, 0.6, 1] },
        );
      } else if (!reduce) {
        // The trick closed and left the table before the card got there: let it go.
        await animate(scope.current, { opacity: 0, scale: 0.6 }, { duration: 0.25 });
      }
      if (!cancelled) onDone();
    })();
    return () => {
      cancelled = true;
    };
  }, [flight, animate, scope, reduce, onDone]);

  const { from } = flight;
  return (
    <div
      ref={scope}
      className="vuelo"
      aria-hidden="true"
      style={{
        left: from.left,
        top: from.top,
        width: from.width,
        height: from.height,
        // The card is sized in em: the same size it had in the hand.
        ['--fs' as string]: `${from.width / 6}px`,
      }}
    >
      <Card card={flight.card} tigressAs={flight.tigressAs} />
    </div>
  );
}
