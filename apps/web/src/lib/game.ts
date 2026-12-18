import { type BonusItem, leadSuit, type PlayerView, suitLabel } from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';

export function seatName(view: RoomView, id: string | null): string {
  return view.seats.find((s) => s.id === id)?.name ?? '?';
}

export function seatIndex(game: PlayerView, id: string): number {
  return Math.max(
    0,
    game.players.findIndex((p) => p.id === id),
  );
}

/**
 * Seat ids in the order they play the current trick, or the next one from the deal on: whoever
 * sits after the dealer opens the first. While a closed trick is still on the table (and its
 * pirate power is used) the order stays that of the trick, so the route does not reshuffle.
 */
export function turnOrder(game: PlayerView): string[] {
  if ((game.phase === 'trick_done' || game.phase === 'power') && game.lastTrick) {
    return game.lastTrick.plays.map((p) => p.playerId);
  }
  const n = game.players.length;
  const leader = seatIndex(game, game.leaderId);
  return Array.from({ length: n }, (_, i) => game.players[(leader + i) % n]?.id ?? '');
}

/** Position (1 = opens) of a player in that order. */
export function playOrder(game: PlayerView, id: string): number {
  return turnOrder(game).indexOf(id) + 1;
}

/** Players sorted in that order. */
export function inPlayOrder<T extends { id: string }>(game: PlayerView, players: T[]): T[] {
  return [...players].sort((a, b) => playOrder(game, a.id) - playOrder(game, b.id));
}

/** Text of the status banner over the felt. */
export function statusText(view: RoomView, game: PlayerView): { text: string; hot: boolean } {
  const mine = game.turnId === game.me;
  if (game.phase === 'bids_revealed') return { text: 'Apuestas reveladas', hot: false };
  if (game.phase === 'power' && game.pendingPower) {
    const { playerId } = game.pendingPower;
    return playerId === game.me
      ? { text: '¡Ganaste con un Pirata! Usa su poder', hot: true }
      : { text: `${seatName(view, playerId)} gana la baza con un Pirata`, hot: false };
  }
  if (game.phase === 'trick_done' && game.lastTrick) {
    if (game.lastTrick.destroyed) return { text: '¡La baza se destruye!', hot: true };
    const winner = game.lastTrick.winnerId;
    return winner === game.me
      ? { text: '¡Te llevas la baza!', hot: true }
      : { text: `${seatName(view, winner)} se lleva la baza`, hot: false };
  }
  if (game.phase === 'playing') {
    if (!mine) return { text: `${seatName(view, game.turnId)} está jugando…`, hot: false };
    if (game.trick.length === 0) return { text: 'Tu turno · abres la baza', hot: true };
    const lead = leadSuit(game.trick);
    return lead
      ? { text: `Tu turno · sigue ${suitLabel(lead)} si puedes`, hot: true }
      : { text: 'Tu turno · juega cualquier carta', hot: true };
  }
  return { text: '', hot: false };
}

/** Why a card in hand cannot be played now, or null when it can. */
export function illegalReason(game: PlayerView): string {
  const lead = leadSuit(game.trick);
  return lead
    ? `Tienes ${suitLabel(lead)}: debes seguir el palo o jugar una carta especial.`
    : 'Ahora no puedes jugar esa carta.';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Where a bonus comes from, in words: "14 de Loros", "Skull King captura 2 piratas". */
export function bonusLabel(item: BonusItem): string {
  switch (item.type) {
    case 'high_card':
      return `14 de ${suitLabel(item.suit)}`;
    case 'pirate_captures_mermaid':
      return `Pirata captura ${plural(item.count, 'Sirena', 'Sirenas')}`;
    case 'skullking_captures_pirate':
      return `Skull King captura ${plural(item.count, 'pirata', 'piratas')}`;
    case 'mermaid_captures_skullking':
      return 'Sirena captura al Skull King';
  }
}
