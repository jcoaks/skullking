import type { Random } from './random';
import type { GameState, PlayerId } from './types';

export type BotEvent =
  | { type: 'bid_zero'; playerId: PlayerId }
  | { type: 'bid_high'; playerId: PlayerId }
  | { type: 'won_trick'; playerId: PlayerId }
  | { type: 'skullking_wins'; playerId: PlayerId }
  | { type: 'mermaid_wins'; playerId: PlayerId }
  | { type: 'trick_destroyed'; playerId: PlayerId }
  | { type: 'round_exact'; playerId: PlayerId }
  | { type: 'round_missed'; playerId: PlayerId }
  | { type: 'game_won'; playerId: PlayerId };

const LINES: Record<BotEvent['type'], string[]> = {
  bid_zero: ['Hoy no gano ni una.', 'Yo me escondo en la bodega.', 'Cero. Que nadie me mire.'],
  bid_high: ['Esta ronda es mía.', 'Tengo buenas cartas, lo huelo.', 'Apuesto fuerte.'],
  won_trick: ['¡Eso es mío!', 'Una baza más al cofre.', 'Gracias por la propina.'],
  skullking_wins: ['¡Arrodillaos ante el Skull King!', 'El rey nunca pierde. Casi nunca.'],
  mermaid_wins: ['Las sirenas mandan.', 'Al rey se le mojó la corona.'],
  trick_destroyed: ['¡Se la tragó el mar!', 'Ni rastro de la baza.'],
  round_exact: ['Cuenta clara, cofre lleno.', 'Justo lo que dije.'],
  round_missed: ['Me falló el viento.', 'Para la próxima, grumete.'],
  game_won: ['¡Soy el capitán de este barco!', 'Invitad a ron, he ganado.'],
};

/** A line for a bot to say. `random` only picks among the phrases. */
export function botRemark(event: BotEvent, random: Random): string {
  const lines = LINES[event.type];
  return lines[Math.floor(random() * lines.length)] as string;
}

/** Things bots may comment on in the state the game just entered. */
export function botEvents(state: GameState): BotEvent[] {
  const botIds = new Set(state.players.filter((p) => p.bot).map((p) => p.id));
  const events: BotEvent[] = [];

  if (state.phase === 'bids_revealed') {
    for (const id of botIds) {
      const bid = state.bids[id] ?? 0;
      if (bid === 0) events.push({ type: 'bid_zero', playerId: id });
      else if (bid >= 3 && bid >= state.cardsInRound * 0.6)
        events.push({ type: 'bid_high', playerId: id });
    }
  }

  if (state.phase === 'trick_done' && state.lastTrick) {
    const { winnerId, plays, destroyed } = state.lastTrick;
    if (destroyed) {
      const maker = plays.find((p) => p.card.kind === 'kraken' || p.card.kind === 'whale');
      if (maker && botIds.has(maker.playerId))
        events.push({ type: 'trick_destroyed', playerId: maker.playerId });
    } else if (winnerId && botIds.has(winnerId)) {
      const winning = plays.find((p) => p.playerId === winnerId);
      if (winning?.card.kind === 'skullking')
        events.push({ type: 'skullking_wins', playerId: winnerId });
      else if (winning?.card.kind === 'mermaid' && plays.some((p) => p.card.kind === 'skullking')) {
        events.push({ type: 'mermaid_wins', playerId: winnerId });
      } else events.push({ type: 'won_trick', playerId: winnerId });
    }
  }

  if (state.phase === 'round_scored') {
    const rows = state.history[state.history.length - 1]?.rows ?? [];
    for (const row of rows) {
      if (!botIds.has(row.playerId)) continue;
      events.push({
        type: row.bid === row.won ? 'round_exact' : 'round_missed',
        playerId: row.playerId,
      });
    }
  }

  if (state.phase === 'game_over') {
    for (const id of state.winners)
      if (botIds.has(id)) events.push({ type: 'game_won', playerId: id });
  }
  return events;
}
