import { describe, expect, it } from 'vitest';
import vectors from '../../../config/skullking-test-vectors.json';
import { cardsInRound, parseCard } from './cards';
import { scoreRound } from './scoring';
import { parsePlay } from './test-helpers';
import { legalCards, resolveTrick } from './trick';

describe('cardsInRound', () => {
  for (const v of vectors.cardsInRound) {
    it(`${v.players} jugadores, ronda ${v.round}, mazo ${v.deck} → ${v.expect}`, () => {
      expect(cardsInRound(v.players, v.round, v.deck)).toBe(v.expect);
    });
  }
});

describe('resolveTrick', () => {
  for (const v of vectors.tricks) {
    it(`${v.id}: ${v.name}`, () => {
      const result = resolveTrick(v.plays.map(parsePlay));
      expect(result.winner).toBe(v.winner);
      expect(result.nextLeader).toBe(v.nextLeader);
      expect(result.destroyed).toBe('destroyed' in v ? v.destroyed : false);
      expect(result.bonus).toBe(v.bonus);
      // The itemised bonus always adds up to the total.
      expect(result.bonusItems.reduce((sum, i) => sum + i.points, 0)).toBe(v.bonus);
      expect(result.alliances).toEqual('alliances' in v ? v.alliances : []);
    });
  }
});

describe('legalCards', () => {
  for (const v of vectors.legalPlays) {
    it(`${v.id}: ${v.name}`, () => {
      const hand = v.hand.map((id) => parseCard(id));
      // Cards in the trick: the Tigress is never played in these vectors.
      const legal = legalCards(hand, v.played.map(parsePlay)).map((c) => c.id);
      expect([...legal].sort()).toEqual([...v.legal].sort());
    });
  }
});

describe('scoreRound', () => {
  for (const v of vectors.roundScores) {
    it(`${v.id}: ${v.name}`, () => {
      expect(scoreRound(v.round, v.bid, v.won, v.rawBonus)).toBe(v.expect);
    });
  }
});
