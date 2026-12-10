import type { MatchLiveState, WorldState } from '@footbras/shared';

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

  // Compute monthly wage liability per club taking active loans into account
  const monthlyWageByClub = new Map<string, number>();
  for (const p of Object.values(world.players)) {
    if (!p.clubId) continue;
    if (p.loan) {
      const share = Math.max(0, Math.min(100, p.loan.wageSharePct)) / 100;
      const borrowerWage = p.salary * share;
      const parentWage = p.salary * (1 - share);
      monthlyWageByClub.set(p.clubId, (monthlyWageByClub.get(p.clubId) ?? 0) + borrowerWage);
      if (world.clubs[p.loan.parentClubId]) {
        monthlyWageByClub.set(
          p.loan.parentClubId,
          (monthlyWageByClub.get(p.loan.parentClubId) ?? 0) + parentWage,
        );
      }
    } else {
      monthlyWageByClub.set(p.clubId, (monthlyWageByClub.get(p.clubId) ?? 0) + p.salary);
    }
  }

  for (const club of Object.values(world.clubs)) {
    // Only charge round payroll on clubs that actually played in this round
    // (prevents Serie D/C/B clubs from paying wages during Copa/Continental-only rounds!)
    if (!playedClubIds.has(club.id)) continue;
    const monthlyWages = monthlyWageByClub.get(club.id) ?? 0;
    // ~45-50 matches per season -> 20% of monthly payroll per match played
    const roundWage = Math.round(monthlyWages * 0.2);
    club.cash -= roundWage;
    club.lastWagesPaid = roundWage;
  }
}
