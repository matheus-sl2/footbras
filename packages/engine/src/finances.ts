import type { MatchLiveState, WorldState } from '@footbras/shared';
import { getClubPlayers } from './lineup.js';

export function applyRoundFinances(
  world: WorldState,
  completedMatches: MatchLiveState[],
): void {
  // Ticket revenue for home clubs
  for (const match of completedMatches) {
    const home = world.clubs[match.home.clubId];
    if (!home) continue;
    home.cash += match.ticketRevenue;
    home.lastTicketRevenue = match.ticketRevenue;
  }

  // Round wage bill for every club
  for (const club of Object.values(world.clubs)) {
    const squad = getClubPlayers(club.id, world.players);
    const monthlyWages = squad.reduce((sum, p) => sum + p.salary, 0);
    // ~4 rounds per month -> 25% of monthly payroll per round
    const roundWage = Math.round(monthlyWages * 0.25);
    club.cash -= roundWage;
    club.lastWagesPaid = roundWage;
  }
}
