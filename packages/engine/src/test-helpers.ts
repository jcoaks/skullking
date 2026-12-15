import { chooseBotPower } from './bot';
import { parseCard } from './cards';
import { applyAction, legalFor, turnPlayer } from './game';
import type { Random } from './random';
import type { Action, GameState, Player, TrickCard } from './types';
import { viewFor } from './view';

export function makePlayers(count: number, bots = 0): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Jugador ${i + 1}`,
    bot: i >= count - bots,
  }));
}

/** Vector notation: `parrot-7`, `pirate-rosie`, `tigress:pirate`, `tigress:escape`, `mermaid`... */
export function parsePlay(code: string): TrickCard {
  const [id = '', choice] = code.split(':');
  const card = parseCard(id);
  if (card.kind === 'tigress') {
    return { card, tigressAs: choice === 'pirate' ? 'pirate' : 'escape' };
  }
  return { card };
}

/** Applies an action that must be valid; fails the test loudly otherwise. */
export function must(state: GameState, action: Action, random: Random): GameState {
  const result = applyAction(state, action, random);
  if (!result.ok) throw new Error(`${action.type}: ${result.error.code} ${result.error.message}`);
  return result.value;
}

/** A random but legal next step for whoever has to act (or for the clock). */
export function nextStep(state: GameState, random: Random): Action {
  switch (state.phase) {
    case 'bidding': {
      const player = state.players.find((p) => state.bids[p.id] === null);
      const amount = Math.floor(random() * (state.cardsInRound + 1));
      return { type: 'bid', playerId: (player as Player).id, amount };
    }
    case 'playing': {
      const playerId = turnPlayer(state).id;
      const legal = legalFor(state, playerId);
      const cardId = legal[Math.floor(random() * legal.length)] as string;
      const card = state.hands[playerId]?.find((c) => c.id === cardId);
      return card?.kind === 'tigress'
        ? { type: 'play_card', playerId, cardId, tigressAs: random() < 0.5 ? 'pirate' : 'escape' }
        : { type: 'play_card', playerId, cardId };
    }
    case 'power': {
      const playerId = state.pendingPower?.playerId as string;
      return { type: 'use_power', playerId, ...chooseBotPower(viewFor(state, playerId), random) };
    }
    default:
      return { type: 'advance' };
  }
}
