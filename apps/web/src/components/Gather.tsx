import type { Card as CardData, TigressChoice } from '@skullking/engine';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Card } from './Card';

/** One card of the closed trick, where it lies on the table. */
export type Lying = {
  card: CardData;
  tigressAs?: TigressChoice;
  rect: { left: number; top: number; width: number; height: number };
};

/** How long before the next trick the cards start moving: the animation, then a moment to see the count go up. */
export const GATHER_LEAD_MS = 1900;
const PILE_S = 0.38;
const REST_MS = 140;
const AWAY_S = 0.55;

const centre = (r: { left: number; top: number; width: number; height: number }) => ({
  x: r.left + r.width / 2,
  y: r.top + r.height / 2,
});

/**
 * The closed trick is swept into a pile in the middle of the table and carried off to the winner's
 * count (their seat on the route, or your «Ganadas»). A destroyed trick sinks instead: Sink.tsx.
 * Calls `onDone` when the cards have arrived, so the count can go up then.
 */
export function TrickGather({
  cards,
  target,
  pile,
  onDone,
}: {
  cards: Lying[];
  /** Where the cards go: the winner's count. Null when nobody wins the trick. */
  target: DOMRect | null;
  /** The middle of the table, where they are gathered first. */
  pile: DOMRect;
  onDone: () => void;
}) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (reduce) {
      done.current();
      return;
    }
    let cancelled = false;
    const nodes = Array.from(scope.current.querySelectorAll<HTMLElement>('.clon'));
    const mid = centre(pile);
    const half = (cards.length - 1) / 2;
    (async () => {
      // 1. Swept together into a slightly fanned pile.
      await Promise.all(
        nodes.map((el, i) => {
          const c = centre(cards[i]?.rect ?? pile);
          return animate(
            el,
            {
              x: mid.x - c.x + (i - half) * 7,
              y: mid.y - c.y + (i - half) * 2,
              rotate: (i - half) * 5,
            },
            { duration: PILE_S, ease: [0.3, 0.7, 0.4, 1], delay: i * 0.04 },
          );
        }),
      );
      if (cancelled) return;
      await new Promise((r) => setTimeout(r, REST_MS));
      if (cancelled) return;
      // 2. Off to the winner, shrinking as they go; or down into the table.
      await Promise.all(
        nodes.map((el, i) => {
          const c = centre(cards[i]?.rect ?? pile);
          if (!target) {
            return animate(
              el,
              { y: mid.y - c.y + 40, scale: 0.4, opacity: 0, rotate: (i - half) * 25 },
              { duration: AWAY_S, ease: 'easeIn' },
            );
          }
          const t = centre(target);
          const scale = Math.max(
            0.12,
            Math.min(0.5, (target.height * 1.4) / (cards[i]?.rect.height ?? 1)),
          );
          return animate(
            el,
            { x: t.x - c.x, y: t.y - c.y, scale, rotate: 0, opacity: [1, 1, 0] },
            {
              duration: AWAY_S,
              ease: [0.5, 0, 0.7, 1],
              delay: i * 0.03,
              // Opacity stays full almost to the end: the cards are seen landing on the count.
              opacity: { duration: AWAY_S, times: [0, 0.85, 1], delay: i * 0.03 },
            },
          );
        }),
      );
      if (!cancelled) done.current();
    })();
    return () => {
      cancelled = true;
    };
  }, [animate, scope, reduce, cards, target, pile]);

  return (
    <div ref={scope} aria-hidden="true">
      {cards.map((c) => (
        <motion.div
          key={c.card.id}
          className="vuelo clon"
          style={{
            left: c.rect.left,
            top: c.rect.top,
            width: c.rect.width,
            height: c.rect.height,
            ['--fs' as string]: `${c.rect.width / 6}px`,
          }}
        >
          <Card card={c.card} tigressAs={c.tigressAs} />
        </motion.div>
      ))}
    </div>
  );
}
