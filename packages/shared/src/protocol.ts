import type {
  ClientRoomState,
  Club,
  ClubTactics,
  Competition,
  Fixture,
  JobOffer,
  LiveSessionState,
  MatchSpeed,
  NationalTeam,
  NewsItem,
  OfferType,
  Player,
  PublicManager,
  RoomPhase,
  TrainingFocus,
  TransferOffer,
} from './types.js';

export interface ClientStatePatch {
  phase?: RoomPhase;
  currentRound?: number;
  seasonEnded?: boolean;
  managers?: Record<string, PublicManager>;
  clubs?: Record<string, Club>;
  nationalTeams?: Record<string, NationalTeam>;
  players?: Record<string, Player>;
  competitions?: Record<string, Competition>;
  fixtures?: Record<string, Fixture>;
  roundFixtureIds?: Record<number, string[]>;
  offers?: Record<string, TransferOffer>;
  jobOffers?: Record<string, JobOffer>;
  news?: NewsItem[];
  live?: LiveSessionState | null;
}

export type QuickSimMode =
  | 'CURRENT_ROUND'
  | 'SKIP_STATE'
  | 'NEXT_5_ROUNDS'
  | 'REST_OF_SEASON';

export type ClientMessage =
  | { type: 'ping' }
  | { type: 'lobby:select_club'; clubId: string }
  | { type: 'lobby:start_game' }
  | { type: 'club:update_lineup'; lineup: string[]; bench: string[] }
  | { type: 'club:auto_lineup' }
  | { type: 'club:save_preset' }
  | { type: 'club:load_preset' }
  | { type: 'club:update_tactics'; tactics: ClubTactics }
  | { type: 'club:set_training'; focus: TrainingFocus }
  | {
      type: 'club:set_roles';
      captainId: string | null;
      penaltyTakerId: string | null;
    }
  | { type: 'club:set_ticket_price'; ticketPrice: number }
  | {
      type: 'club:upgrade_stadium';
      upgradeType: 'CAPACITY' | 'LEVEL';
      seatsToAdd?: number;
    }
  | { type: 'club:sign_sponsor'; sponsorOfferId: string }
  | { type: 'club:cancel_sponsor' }
  | { type: 'club:upgrade_youth_academy' }
  | { type: 'club:scout_youth' }
  | { type: 'club:promote_youth'; prospectId: string }
  | { type: 'club:release_youth'; prospectId: string }
  | {
      type: 'transfer:make_offer';
      playerId: string;
      amount: number;
      offeredSalary: number;
      offerType?: OfferType;
      loanRounds?: number;
      wageSharePct?: number;
      swapPlayerIds?: string[];
    }
  | {
      type: 'transfer:counter_offer';
      offerId: string;
      amount: number;
    }
  | { type: 'transfer:cancel_offer'; offerId: string }
  | { type: 'transfer:respond_offer'; offerId: string; accept: boolean }
  | { type: 'transfer:toggle_list'; playerId: string; listed: boolean }
  | { type: 'transfer:release_player'; playerId: string }
  | { type: 'transfer:return_loan'; playerId: string }
  | { type: 'career:respond_job_offer'; offerId: string; accept: boolean }
  | { type: 'career:resign_club' }
  | { type: 'career:resign_national_team' }
  | { type: 'national:call_up'; squadPlayerIds: string[] }
  | { type: 'national:auto_call_up' }
  | { type: 'national:update_lineup'; lineup: string[]; bench: string[] }
  | { type: 'national:update_tactics'; tactics: ClubTactics }
  | { type: 'round:toggle_ready'; ready: boolean }
  | { type: 'round:force_advance' }
  | { type: 'round:quick_simulate'; mode: QuickSimMode }
  | { type: 'manager:set_ai_takeover'; targetManagerId: string; enabled: boolean }
  | { type: 'manager:remove'; targetManagerId: string }
  | { type: 'match:set_speed'; speed: MatchSpeed }
  | { type: 'match:pause' }
  | { type: 'match:resume' }
  | { type: 'match:force_resume' }
  | { type: 'match:halftime_ready' }
  | {
      type: 'match:substitute';
      fixtureId: string;
      outPlayerId: string;
      inPlayerId: string;
    }
  | {
      type: 'match:change_tactics';
      fixtureId: string;
      tactics: ClubTactics;
    }
  | {
      type: 'match:swap_positions';
      fixtureId: string;
      playerAId: string;
      playerBId: string;
    }
  | {
      type: 'match:move_to_slot';
      fixtureId: string;
      playerId: string;
      targetSlotIndex: number;
    }
  | { type: 'round:continue_after_match' }
  | { type: 'season:advance' };

export type ServerMessage =
  | { type: 'pong' }
  | { type: 'state:sync'; state: ClientRoomState }
  | { type: 'state:patch'; patch: ClientStatePatch }
  | { type: 'live:tick'; live: LiveSessionState }
  | { type: 'error'; code: string; message: string }
  | {
      type: 'toast';
      level: 'info' | 'success' | 'warning';
      message: string;
    };
