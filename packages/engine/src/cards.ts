import { HIGH_RANK, LOW_RANK, PIRATE_IDS, rules, SUIT_IDS } from './rules';
import type {
  Card,
  EffectiveKind,
  ModuleId,
  PirateId,
  SpecialCard,
  SuitId,
  TrickCard,
} from './types';

const SPECIAL_KINDS = [
  'tigress',
  'skullking',
  'mermaid',
  'escape',
  'loot',
  'kraken',
  'whale',
] as const;

/** Card id → card. Ids: `parrot-7`, `pirate-rosie`, `tigress`, `skullking`, `mermaid-1`, `escape-3`... */
export function parseCard(id: string): Card {
  const [head = '', tail] = id.split('-');
  if ((SUIT_IDS as string[]).includes(head)) {
    const rank = Number(tail);
    if (!Number.isInteger(rank) || rank < LOW_RANK || rank > HIGH_RANK) {
      throw new RangeError(`Carta desconocida: ${id}`);
    }
    return { id, kind: 'suit', suit: head as SuitId, rank };
  }
  if (head === 'pirate') {
    if (!(PIRATE_IDS as string[]).includes(tail ?? '')) {
      throw new RangeError(`Carta desconocida: ${id}`);
    }
    return { id, kind: 'pirate', pirate: tail as PirateId };
  }
  const kind = SPECIAL_KINDS.find((k) => k === head);
  if (!kind) throw new RangeError(`Carta desconocida: ${id}`);
  return { id, kind } satisfies SpecialCard;
}

/** What the card counts as inside a trick. A Tigress without a choice is a programming error. */
export function effectiveKind(play: TrickCard): EffectiveKind {
  const { card } = play;
  if (card.kind !== 'tigress') return card.kind;
  if (!play.tigressAs) throw new RangeError('La Tigresa necesita una elección (pirata o huida)');
  return play.tigressAs;
}

/** Cards that behave like an Escape: they never set the lead suit. */
export function isEscapeLike(kind: EffectiveKind): boolean {
  return kind === 'escape' || kind === 'loot';
}

/** Builds the unshuffled deck for the active modules. */
export function buildDeck(modules: readonly ModuleId[] = []): Card[] {
  const deck: Card[] = [];
  for (const suit of rules.deck.suits) {
    const [low = LOW_RANK, high = HIGH_RANK] = suit.ranks;
    for (let rank = low; rank <= high; rank++) {
      deck.push({ id: `${suit.id}-${rank}`, kind: 'suit', suit: suit.id as SuitId, rank });
    }
  }
  for (const pirate of PIRATE_IDS) deck.push({ id: `pirate-${pirate}`, kind: 'pirate', pirate });
  deck.push({ id: 'tigress', kind: 'tigress' });
  deck.push({ id: 'skullking', kind: 'skullking' });
  for (let i = 1; i <= 2; i++) deck.push({ id: `mermaid-${i}`, kind: 'mermaid' });
  for (let i = 1; i <= 5; i++) deck.push({ id: `escape-${i}`, kind: 'escape' });
  if (modules.includes('kraken_whale')) {
    deck.push({ id: 'kraken', kind: 'kraken' }, { id: 'whale', kind: 'whale' });
  }
  if (modules.includes('loot')) {
    for (let i = 1; i <= 2; i++) deck.push({ id: `loot-${i}`, kind: 'loot' });
  }
  return deck;
}

/** `min(round, floor(deckSize / players))` */
export function cardsInRound(players: number, round: number, deckSize: number): number {
  return Math.min(round, Math.floor(deckSize / players));
}

const HAND_ORDER: Record<string, number> = {
  parrot: 0,
  chest: 1,
  map: 2,
  jolly: 3,
  escape: 4,
  loot: 5,
  mermaid: 6,
  pirate: 7,
  tigress: 8,
  skullking: 9,
  kraken: 10,
  whale: 11,
};

/** Hand order of the UI: suits (ascending), then the special cards. */
export function sortHand(cards: readonly Card[]): Card[] {
  const key = (c: Card) =>
    c.kind === 'suit' ? (HAND_ORDER[c.suit] ?? 0) : (HAND_ORDER[c.kind] ?? 0);
  return [...cards].sort((a, b) => {
    const byGroup = key(a) - key(b);
    if (byGroup !== 0) return byGroup;
    const rankA = a.kind === 'suit' ? a.rank : 0;
    const rankB = b.kind === 'suit' ? b.rank : 0;
    return rankA - rankB || a.id.localeCompare(b.id);
  });
}

const SUIT_NAMES: Record<string, string> = {
  parrot: 'Loros',
  chest: 'Cofres',
  map: 'Mapas',
  jolly: 'Jolly Roger',
};

const SPECIAL_NAMES: Record<string, string> = {
  tigress: 'Tigresa',
  skullking: 'Skull King',
  mermaid: 'Sirena',
  escape: 'Huida',
  loot: 'Botín',
  kraken: 'Kraken',
  whale: 'Ballena Blanca',
  pirate: 'Pirata',
};

/** Spanish name of a card: `Loros 7`, `Pirata`, `Skull King`. */
export function cardLabel(card: Card): string {
  return card.kind === 'suit'
    ? `${SUIT_NAMES[card.suit]} ${card.rank}`
    : (SPECIAL_NAMES[card.kind] as string);
}

export function suitLabel(suit: SuitId): string {
  return SUIT_NAMES[suit] as string;
}
