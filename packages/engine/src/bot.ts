import type { Random } from './random';
import { legalCards, resolveTrick } from './trick';
import type { Card, TigressChoice, TrickCard } from './types';
import type { PlayerView } from './view';

/** Estimated tricks a card wins on its own (`docs/stack.md`, Bots). */
function trickValue(card: Card): number {
  switch (card.kind) {
    case 'skullking':
      return 0.9;
    case 'pirate':
      return 0.8;
    case 'tigress':
      return 0.6;
    case 'mermaid':
      return 0.5;
    case 'suit':
      if (card.suit === 'jolly') return card.rank >= 10 ? 0.7 : card.rank >= 6 ? 0.25 : 0.1;
      return card.rank === 14 ? 0.5 : card.rank >= 12 ? 0.15 : 0;
    default:
      return 0;
  }
}

/** The bid a bot (or the server, when a human's timer runs out) places. */
export function chooseBotBid(view: PlayerView): number {
  const estimate = view.hand.reduce((sum, card) => sum + trickValue(card), 0);
  return Math.max(0, Math.min(view.cardsInRound, Math.round(estimate)));
}

/** Rough strength used only to order cards that win or lose the same way. */
function strength(card: Card, choice: TigressChoice | undefined, skullKingOut: boolean): number {
  switch (card.kind) {
    case 'suit':
      return card.suit === 'jolly' ? 20 + card.rank : card.rank;
    case 'escape':
    case 'loot':
      return 0;
    case 'mermaid':
      return skullKingOut ? 45 : 40;
    case 'pirate':
      return 50;
    case 'tigress':
      return choice === 'pirate' ? 50 : 0;
    case 'skullking':
      return 60;
    default:
      return 30;
  }
}

export interface BotPlay {
  cardId: string;
  tigressAs?: TigressChoice;
}

interface Option {
  card: Card;
  tigressAs?: TigressChoice;
  wins: boolean;
  power: number;
}

function skullKingPlayed(view: PlayerView): boolean {
  const seen = [...view.closedTricks.flatMap((t) => t.plays), ...view.trick];
  return seen.some((p) => p.card.kind === 'skullking');
}

/** Picks the card to play. Only uses what the player can see. */
export function chooseBotPlay(view: PlayerView, random: Random): BotPlay {
  const legal = legalCards(view.hand, view.trick).filter((c) => view.legalCardIds.includes(c.id));
  const pool = legal.length > 0 ? legal : view.hand;
  const me = view.players.find((p) => p.id === view.me);
  const need = (me?.bid ?? 0) - (me?.tricksWon ?? 0);
  const wantsWin = need > 0;
  const lastToPlay = view.trick.length === view.players.length - 1;
  const kingOut = skullKingPlayed(view);

  const options: Option[] = pool.flatMap((card) => {
    const choices: (TigressChoice | undefined)[] =
      card.kind === 'tigress' ? ['pirate', 'escape'] : [undefined];
    return choices.map((tigressAs) => {
      const play: TrickCard = tigressAs ? { card, tigressAs } : { card };
      const resolution = resolveTrick([...view.trick, play]);
      const myIndex = view.trick.length;
      return {
        card,
        tigressAs,
        wins: resolution.winner === myIndex,
        power: strength(card, tigressAs, kingOut),
      };
    });
  });

  const byPower = (a: Option, b: Option) => a.power - b.power;
  const winners = options.filter((o) => o.wins).sort(byPower);
  const losers = options.filter((o) => !o.wins).sort(byPower);
  const pick = (list: Option[], i: number) => list[Math.max(0, Math.min(list.length - 1, i))];

  let chosen: Option | undefined;
  if (wantsWin) {
    // The cheapest sure win when I am last; otherwise a card that is likelier to hold.
    chosen = winners.length
      ? pick(winners, lastToPlay ? 0 : Math.floor((winners.length - 1) * 0.6))
      : pick(losers, 0);
  } else {
    // Dump the highest card that still loses; if everything wins, win with the weakest.
    chosen = losers.length ? pick(losers, losers.length - 1) : pick(winners, 0);
  }
  chosen ??= options[Math.floor(random() * options.length)];
  if (!chosen) throw new RangeError('El bot no tiene cartas para jugar');
  return chosen.tigressAs
    ? { cardId: chosen.card.id, tigressAs: chosen.tigressAs }
    : { cardId: chosen.card.id };
}

/** What a bot does with a pirate power: the payload of `use_power` without type and player. */
export interface BotPower {
  skip?: boolean;
  target?: string;
  discard?: string[];
  wager?: number;
  delta?: number;
}

export function chooseBotPower(view: PlayerView, random: Random): BotPower {
  const pending = view.pendingPower;
  const me = view.players.find((p) => p.id === view.me);
  if (!pending || !me) return { skip: true };
  const need = (me.bid ?? 0) - me.tricksWon;
  const remaining = view.cardsInRound - view.trickNumber;

  switch (pending.pirate) {
    case 'rosie': {
      if (need > 0) return { target: me.id };
      const others = view.players.filter((p) => p.id !== me.id);
      return { target: others[Math.floor(random() * others.length)]?.id ?? me.id };
    }
    case 'bendt': {
      if (pending.stage === 'choose') return {};
      // Short of wins: keep the strong cards. Otherwise get rid of them.
      const sorted = [...view.hand].sort((a, b) => trickValue(a) - trickValue(b));
      const dump = need > 0 ? sorted.slice(0, 2) : sorted.slice(-2);
      return { discard: dump.map((c) => c.id) };
    }
    case 'rascal':
      return { wager: need === 0 ? (remaining <= 1 ? 10 : 0) : 0 };
    case 'harry':
      return { delta: need > remaining ? -1 : need < 0 ? 1 : 0 };
    default:
      return {};
  }
}
