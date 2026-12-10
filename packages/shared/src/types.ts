export type Position = 'GOL' | 'LAT' | 'ZAG' | 'MEI' | 'ATA';

export type Trait =
  | 'FINALIZACAO'
  | 'ARMACAO'
  | 'DESARME'
  | 'VELOCIDADE'
  | 'DRIBLE'
  | 'CABECEIO'
  | 'DEFESA'
  | 'PASSE'
  | 'ESTRELA';

export type Formation =
  | '4-4-2'
  | '4-3-3'
  | '3-5-2'
  | '4-5-1'
  | '5-3-2'
  | '4-2-3-1';

export type TacticalStyle = 'DEFENSIVO' | 'EQUILIBRADO' | 'OFENSIVO';

export type MarkingStyle = 'LEVE' | 'NORMAL' | 'PESADA';

export type DivisionId = 'A' | 'B' | 'C' | 'D';

export type ClubLeagueTier = DivisionId | 'EXT';

export type WorldMode = 'BRAZIL' | 'EUROPE';

export type TrainingFocus =
  | 'EQUILIBRADO'
  | 'FISICO'
  | 'ATAQUE'
  | 'DEFESA'
  | 'JOVENS';

export type MatchSpeed = 1 | 2 | 4 | 'INSTANT';

export type RoomPhase =
  | 'LOBBY'
  | 'BETWEEN_ROUNDS'
  | 'MATCHDAY_LIVE'
  | 'POST_MATCH';

export interface ClubTactics {
  formation: Formation;
  style: TacticalStyle;
  marking: MarkingStyle;
}

export interface PlayerLoan {
  parentClubId: string;
  returnSeasonYear: number;
  returnRound: number;
  wageSharePct: number;
  loanFee: number;
}

export interface Player {
  id: string;
  name: string;
  clubId: string | null;
  nationality: string;
  position: Position;
  age: number;
  strength: number;
  traits: Trait[];
  energy: number;
  morale: number;
  salary: number;
  marketValue: number;
  yellowCards: number;
  redCards: number;
  suspendedMatches: number;
  injuredMatches: number;
  listedForSale: boolean;
  listedSinceRound?: number;
  goalsSeason: number;
  assistsSeason: number;
  isYouthAcademy?: boolean;
  loan?: PlayerLoan | null;
}

export interface StadiumUpgrade {
  type: 'CAPACITY' | 'LEVEL';
  targetValue: number;
  roundsRemaining: number;
  totalRounds: number;
  cost: number;
  description: string;
}

export type SponsorTier = 'REGIONAL' | 'NACIONAL' | 'MASTER' | 'INTERNACIONAL';

export interface SponsorOffer {
  id: string;
  name: string;
  tier: SponsorTier;
  perRoundRevenue: number;
  signingBonus: number;
  winBonus: number;
  durationRounds: number;
  minReputation: number;
}

export interface SponsorDeal {
  id: string;
  name: string;
  tier: SponsorTier;
  perRoundRevenue: number;
  signingBonus: number;
  winBonus: number;
  roundsRemaining: number;
  totalRounds: number;
}

export interface YouthProspect {
  id: string;
  name: string;
  nationality: string;
  position: Position;
  age: number;
  strength: number;
  potential: number;
  traits: Trait[];
  salary: number;
  marketValue: number;
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  state: string;
  country: string;
  isForeign?: boolean;
  leagueName?: string;
  division: ClubLeagueTier;
  primaryColor: string;
  secondaryColor: string;
  reputation: number;
  boardConfidence: number;
  cash: number;
  reservedFunds: number;
  stadiumName: string;
  stadiumCapacity: number;
  stadiumLevel?: number;
  stadiumUpgrade?: StadiumUpgrade | null;
  ticketPrice: number;
  sponsor?: SponsorDeal | null;
  availableSponsors?: SponsorOffer[];
  lastSponsorRevenue?: number;
  youthAcademyLevel?: number;
  youthSquad?: YouthProspect[];
  lastYouthScoutRound?: number;
  youthScoutsUsedSeason?: number;
  lineup: string[];
  bench: string[];
  tactics: ClubTactics;
  trainingFocus?: TrainingFocus;
  captainId?: string | null;
  penaltyTakerId?: string | null;
  savedPreset?: {
    lineup: string[];
    bench: string[];
    tactics: ClubTactics;
  } | null;
  lastTicketRevenue: number;
  lastWagesPaid: number;
}

export interface NationalTeam {
  id: string;
  name: string;
  shortName: string;
  countryCode: string;
  primaryColor: string;
  secondaryColor: string;
  reputation: number;
  stadiumName: string;
  stadiumCapacity: number;
  ticketPrice: number;
  squadPlayerIds: string[];
  lineup: string[];
  bench: string[];
  tactics: ClubTactics;
  managerId: string | null;
}

export interface CareerEventEntry {
  seasonYear: number;
  round: number;
  text: string;
}

export interface Manager {
  id: string;
  name: string;
  pinHash: string;
  clubId: string | null;
  nationalTeamId: string | null;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  aiTakeover: boolean;
  preferredSpeed: MatchSpeed;
  prestige: number;
  titlesWon: number;
  careerHistory: CareerEventEntry[];
}

export type PublicManager = Omit<Manager, 'pinHash'>;

export type OfferTargetType = 'AI_CLUB' | 'FREE_AGENT' | 'HUMAN_CLUB';

export type OfferType = 'BUY' | 'LOAN';

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClubId: string;
  toClubId: string | null;
  targetType: OfferTargetType;
  offerType?: OfferType;
  amount: number;
  offeredSalary: number;
  loanRounds?: number;
  wageSharePct?: number;
  swapPlayerIds?: string[];
  awaitingClubId?: string | null;
  counterCount?: number;
  status: OfferStatus;
  createdRound: number;
  resolvedRound?: number;
  resolutionNote?: string;
}

export type JobOfferTargetType = 'CLUB' | 'NATIONAL_TEAM';

export type JobOfferReason =
  | 'DEMISSAO'
  | 'DESTAQUE'
  | 'CONVITE_SELECAO'
  | 'FIM_TEMPORADA';

export type JobOfferStatus =
  | 'PENDING'
  | 'ACCEPTED_PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface JobOffer {
  id: string;
  managerId: string;
  targetType: JobOfferTargetType;
  targetId: string;
  targetName: string;
  reason: JobOfferReason;
  status: JobOfferStatus;
  createdRound: number;
  expiresRound: number;
  message: string;
}

export type CompetitionType =
  | 'LEAGUE'
  | 'CUP'
  | 'STATE'
  | 'CONTINENTAL'
  | 'NATIONAL';

export interface Competition {
  id: string;
  name: string;
  type: CompetitionType;
  division?: DivisionId;
  stateCode?: string;
  clubIds: string[];
  groups?: Record<string, string[]>;
  championClubId?: string | null;
}

export type CupStage =
  | 'GRUPOS'
  | 'FASE_1'
  | 'FASE_2'
  | 'OITAVAS'
  | 'QUARTAS'
  | 'SEMIFINAL'
  | 'FINAL';

export interface Fixture {
  id: string;
  competitionId: string;
  roundNumber: number;
  competitionRound: number;
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals: number;
  awayGoals: number;
  cupStage?: CupStage;
  leg?: 1 | 2;
  isSingleLeg?: boolean;
  groupName?: string;
  isNationalMatch?: boolean;
  pairId?: string;
  firstLegHomeGoals?: number;
  firstLegAwayGoals?: number;
  penaltyShootout?: PenaltyShootout;
  winnerClubId?: string | null;
}

export type MatchEventType =
  | 'GOAL'
  | 'YELLOW_CARD'
  | 'RED_CARD'
  | 'INJURY'
  | 'SUBSTITUTION'
  | 'SAVE'
  | 'MISS'
  | 'HALFTIME'
  | 'FULLTIME'
  | 'PENALTIES';

export interface MatchEvent {
  minute: number;
  type: MatchEventType;
  side?: 'home' | 'away';
  clubId?: string;
  playerId?: string;
  assistPlayerId?: string;
  secondaryPlayerId?: string;
  text: string;
}

export interface PenaltyShootout {
  homeScore: number;
  awayScore: number;
  winnerClubId: string;
  kicks: Array<{
    side: 'home' | 'away';
    playerName: string;
    scored: boolean;
  }>;
}

export interface MatchTeamLiveState {
  clubId: string;
  onPitch: string[];
  bench: string[];
  usedBench: string[];
  sentOff: string[];
  injuredOut: string[];
  yellowCarded: string[];
  substitutionsMade: number;
  tactics: ClubTactics;
}

export interface MatchLiveState {
  fixtureId: string;
  competitionId: string;
  cupStage?: CupStage;
  leg?: 1 | 2;
  isSingleLeg?: boolean;
  isNationalMatch?: boolean;
  firstLegHomeGoals?: number;
  firstLegAwayGoals?: number;
  minute: number;
  homeGoals: number;
  awayGoals: number;
  home: MatchTeamLiveState;
  away: MatchTeamLiveState;
  events: MatchEvent[];
  finished: boolean;
  penaltyShootout?: PenaltyShootout;
  winnerClubId?: string | null;
  attendance: number;
  ticketRevenue: number;
}

export interface StandingRow {
  clubId: string;
  clubName: string;
  shortName: string;
  primaryColor: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface NewsItem {
  id: string;
  round: number;
  seasonYear: number;
  category: 'TRANSFER' | 'MATCH' | 'SEASON' | 'BOARD' | 'SYSTEM';
  title: string;
  body: string;
  relatedClubIds?: string[];
}

export interface SeasonAwardsRecord {
  topScorer?: { playerName: string; clubName: string; goals: number };
  topAssister?: { playerName: string; clubName: string; assists: number };
  goldenBall?: { playerName: string; clubName: string; score: number; position: Position };
  bestManager?: { name: string; clubName: string };
}

export interface SeasonChampionRecord {
  seasonYear: number;
  serieA: string;
  serieB: string;
  serieC: string;
  serieD: string;
  copaDoBrasil: string;
  libertadores?: string;
  sulAmericana?: string;
  championsLeague?: string;
  europaLeague?: string;
  copaAmerica?: string;
  stateChampions?: Record<string, string>;
  awards?: SeasonAwardsRecord;
}

export interface WorldState {
  seasonYear: number;
  worldMode?: WorldMode;
  primaryLeagueName?: string;
  currentRound: number;
  totalRounds: number;
  seasonEnded: boolean;
  seed: number;
  clubs: Record<string, Club>;
  nationalTeams: Record<string, NationalTeam>;
  players: Record<string, Player>;
  competitions: Record<string, Competition>;
  fixtures: Record<string, Fixture>;
  roundFixtureIds: Record<number, string[]>;
  roundLabels: Record<number, string>;
  cupNextStageSeeded: Record<string, boolean>;
  offers: Record<string, TransferOffer>;
  jobOffers: Record<string, JobOffer>;
  news: NewsItem[];
  championsHistory: SeasonChampionRecord[];
  nextSeasonLibertadoresIds?: string[];
  nextSeasonSulAmericanaIds?: string[];
}

export interface LiveSessionState {
  matches: Record<string, MatchLiveState>;
  pausedBy: string[];
  halftimePaused: boolean;
  halftimeReadyManagerIds: string[];
  effectiveSpeed: MatchSpeed;
  playerEnergies?: Record<string, number>;
}

export interface RoomState {
  code: string;
  name: string;
  phase: RoomPhase;
  createdAt: number;
  updatedAt: number;
  managers: Record<string, Manager>;
  world: WorldState;
  live: LiveSessionState | null;
}

export interface ClientWorldState {
  seasonYear: number;
  worldMode?: WorldMode;
  primaryLeagueName?: string;
  currentRound: number;
  totalRounds: number;
  seasonEnded: boolean;
  clubs: Record<string, Club>;
  nationalTeams: Record<string, NationalTeam>;
  players: Record<string, Player>;
  competitions: Record<string, Competition>;
  fixtures: Record<string, Fixture>;
  roundFixtureIds: Record<number, string[]>;
  roundLabels: Record<number, string>;
  offers: Record<string, TransferOffer>;
  jobOffers: Record<string, JobOffer>;
  news: NewsItem[];
  championsHistory: SeasonChampionRecord[];
}

export interface ClientRoomState {
  code: string;
  name: string;
  phase: RoomPhase;
  viewerManagerId: string;
  managers: Record<string, PublicManager>;
  world: ClientWorldState;
  live: LiveSessionState | null;
}
