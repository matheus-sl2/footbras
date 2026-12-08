import type { MatchLiveState, WorldState } from '@footbras/shared';
import { getClubPlayers } from './lineup.js';

export function applyRoundFinances(
  world: WorldState,
  completedMatches: MatchLiveState[],
): void {
  const clubMatches = completedMatches.filter((m) => !m.isNationalMatch);
  if (clubMatches.length === 0) {
    // National-team-only FIFA break: no club ticket revenue or weekly payroll deduction
    return;
  }

  const playedClubIds = new Set<string>();
  for (const match of clubMatches) {
    playedClubIds.add(match.home.clubId);
    playedClubIds.add(match.away.clubId);
    const home = world.clubs[match.home.clubId];
    if (!home) continue;
    home.cash += match.ticketRevenue;
    home.lastTicketRevenue = match.ticketRevenue;
  }

  for (const club of Object.values(world.clubs)) {
    // Only charge round payroll on Brazilian clubs or foreign clubs that actually played this round
    if (club.isForeign && !playedClubIds.has(club.id)) continue;
    const squad = getClubPlayers(club.id, world.players);
    const monthlyWages = squad.reduce((sum, p) => sum + p.salary, 0);
    // ~50 club rounds per season -> 20% of monthly payroll per club round
    const roundWage = Math.round(monthlyWages * 0.2);
    club.cash -= roundWage;
    club.lastWagesPaid = roundWage;
  }
}
