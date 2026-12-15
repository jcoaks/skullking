import { effectiveKind, isEscapeLike } from './cards';
import { CAPTURE_BONUS, HIGH_BONUS, HIGH_RANK } from './rules';
import type {
  Alliance,
  BonusItem,
  Card,
  EffectiveKind,
  SuitId,
  TrickCard,
  TrickResolution,
} from './types';

/**
 * Lead suit: the suit of the first card that is not an Escape (Escape, Loot, Tigress-as-escape).
 * If that card is a character there is no lead suit. Same if the trick only has Escapes.
 */
export function leadSuit(played: readonly TrickCard[]): SuitId | null {
  return leadSuitOf(played.map((play) => ({ kind: effectiveKind(play), card: play.card })));
}

function leadSuitOf(items: readonly { kind: EffectiveKind; card: Card }[]): SuitId | null {
  for (const { kind, card } of items) {
    if (isEscapeLike(kind)) continue;
    return card.kind === 'suit' ? card.suit : null;
  }
  return null;
}

/** Cards of `hand` the player may legally play given the cards already in the trick. */
export function legalCards(hand: readonly Card[], played: readonly TrickCard[]): Card[] {
  const lead = leadSuit(played);
  if (!lead || !hand.some((c) => c.kind === 'suit' && c.suit === lead)) return [...hand];
  return hand.filter((c) => c.kind !== 'suit' || c.suit === lead);
}

interface Entry {
  index: number;
  kind: EffectiveKind;
  card: Card;
}

interface CoreResult {
  winner: number | null;
  items: BonusItem[];
}

const total = (items: readonly BonusItem[]) => items.reduce((sum, i) => sum + i.points, 0);

function firstOf(entries: readonly Entry[], kind: EffectiveKind): Entry | undefined {
  return entries.find((e) => e.kind === kind);
}

function countOf(entries: readonly Entry[], kind: EffectiveKind): number {
  return entries.filter((e) => e.kind === kind).length;
}

/** Steps 2 to 6 of `play.trickResolution`: no Kraken or Whale left in the trick. */
function resolveCore(entries: readonly Entry[]): CoreResult {
  const mermaid = firstOf(entries, 'mermaid');
  const king = firstOf(entries, 'skullking');
  const pirate = firstOf(entries, 'pirate');

  if (mermaid && king) {
    const points = CAPTURE_BONUS.mermaidCapturesSkullKing;
    return { winner: mermaid.index, items: [{ type: 'mermaid_captures_skullking', points }] };
  }
  if (king) {
    const count = countOf(entries, 'pirate');
    const points = CAPTURE_BONUS.skullKingCapturesPirate * count;
    return {
      winner: king.index,
      items: count ? [{ type: 'skullking_captures_pirate', count, points }] : [],
    };
  }
  if (pirate) {
    const count = countOf(entries, 'mermaid');
    const points = CAPTURE_BONUS.pirateCapturesMermaid * count;
    return {
      winner: pirate.index,
      items: count ? [{ type: 'pirate_captures_mermaid', count, points }] : [],
    };
  }
  if (mermaid) return { winner: mermaid.index, items: [] };

  const suited = entries.filter((e) => e.card.kind === 'suit');
  const best = (list: Entry[]): Entry | undefined =>
    list.reduce<Entry | undefined>((top, e) => {
      const rank = e.card.kind === 'suit' ? e.card.rank : 0;
      const topRank = top && top.card.kind === 'suit' ? top.card.rank : 0;
      return !top || rank > topRank ? e : top;
    }, undefined);

  const jolly = best(suited.filter((e) => e.card.kind === 'suit' && e.card.suit === 'jolly'));
  if (jolly) return { winner: jolly.index, items: [] };

  const lead = leadSuitOf(entries);
  const inLead = best(suited.filter((e) => e.card.kind === 'suit' && e.card.suit === lead));
  if (inLead) return { winner: inLead.index, items: [] };

  // Only Escapes (and Loot) are left: the first one wins.
  return { winner: entries[0]?.index ?? null, items: [] };
}

/** Points for every 14 in the trick, whoever played it. They belong to the winner. */
function highCardBonus(entries: readonly Entry[]): BonusItem[] {
  const items: BonusItem[] = [];
  for (const { card } of entries) {
    if (card.kind === 'suit' && card.rank === HIGH_RANK) {
      items.push({ type: 'high_card', suit: card.suit, points: HIGH_BONUS[card.suit] });
    }
  }
  return items;
}

/**
 * Resolves one trick (`play.trickResolution`). `plays` is in play order: index 0 opened.
 * Does not mutate its input.
 */
export function resolveTrick(plays: readonly TrickCard[]): TrickResolution {
  const entries: Entry[] = plays.map((play, index) => ({
    index,
    kind: effectiveKind(play),
    card: play.card,
  }));

  // Step 1: only the last Kraken/Whale played counts.
  let lastBig: Entry | undefined;
  for (const e of entries) if (e.kind === 'kraken' || e.kind === 'whale') lastBig = e;

  if (lastBig?.kind === 'kraken') {
    const rest = entries.filter((e) => e.kind !== 'kraken' && e.kind !== 'whale');
    const wouldWin = resolveCore(rest).winner;
    return {
      winner: null,
      nextLeader: wouldWin ?? lastBig.index,
      destroyed: true,
      bonus: 0,
      bonusItems: [],
      alliances: [],
    };
  }

  if (lastBig?.kind === 'whale') {
    const numbers = entries.filter((e) => e.card.kind === 'suit');
    let top: Entry | undefined;
    for (const e of numbers) {
      const rank = e.card.kind === 'suit' ? e.card.rank : 0;
      const topRank = top && top.card.kind === 'suit' ? top.card.rank : 0;
      if (!top || rank > topRank) top = e;
    }
    if (!top) {
      return {
        winner: null,
        nextLeader: lastBig.index,
        destroyed: true,
        bonus: 0,
        bonusItems: [],
        alliances: [],
      };
    }
    const items = highCardBonus(entries);
    return {
      winner: top.index,
      nextLeader: top.index,
      destroyed: false,
      bonus: total(items),
      bonusItems: items,
      alliances: alliancesOf(entries, top.index),
    };
  }

  const core = resolveCore(entries);
  const { winner } = core;
  if (winner === null) {
    throw new RangeError('Una baza sin cartas no se puede resolver');
  }
  const items = [...core.items, ...highCardBonus(entries)];
  return {
    winner,
    nextLeader: winner,
    destroyed: false,
    bonus: total(items),
    bonusItems: items,
    alliances: alliancesOf(entries, winner),
  };
}

/** One alliance per Loot card won by somebody else. A Loot that wins the trick forms none. */
function alliancesOf(entries: readonly Entry[], winner: number): Alliance[] {
  return entries
    .filter((e) => e.kind === 'loot' && e.index !== winner)
    .map((e) => ({ loot: e.index, winner }));
}
