/**
 * Score of one player for one round. Bonuses only count when the bid is met.
 * Bid 0 pays by round number, not by cards dealt.
 */
export function scoreRound(round: number, bid: number, won: number, rawBonus: number): number {
  if (bid === 0) return won === 0 ? 10 * round : -10 * round;
  return won === bid ? 20 * bid + rawBonus : -10 * Math.abs(won - bid);
}
