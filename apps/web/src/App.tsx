import { Briefcase, Building2, ShoppingBag, Trophy, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  ClientRoomState,
  ClientStatePatch,
} from '@footbras/shared';
import { MusicPlayerWidget } from './components/MusicPlayerWidget';
import { TopBar } from './components/TopBar';
import {
  clearSavedSession,
  FootbrasWsClient,
  loadSavedSession,
  saveSession,
  type SavedSession,
} from './lib/ws-client';
import { CareerTab } from './screens/CareerTab';
import { ClubTab } from './screens/ClubTab';
import { CompetitionsTab } from './screens/CompetitionsTab';
import { HomeScreen } from './screens/HomeScreen';
import { LiveMatchScreen } from './screens/LiveMatchScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { MarketTab } from './screens/MarketTab';
import { SquadTab } from './screens/SquadTab';

type MainTab = 'SQUAD' | 'MARKET' | 'COMPETITIONS' | 'CAREER' | 'CLUB';

interface ToastMessage {
  id: number;
  level: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

function applyLiveEnergies(
  prev: ClientRoomState,
  live: ClientRoomState['live'],
): ClientRoomState {
  const energies = live?.playerEnergies;
  if (!energies || Object.keys(energies).length === 0) {
    return { ...prev, live };
  }
  const updatedPlayers = { ...prev.world.players };
  let changed = false;
  for (const [pid, energy] of Object.entries(energies)) {
    const existing = updatedPlayers[pid];
    if (existing && existing.energy !== energy) {
      updatedPlayers[pid] = { ...existing, energy };
      changed = true;
    }
  }
  return {
    ...prev,
    live,
    world: changed ? { ...prev.world, players: updatedPlayers } : prev.world,
  };
}

function applyStatePatch(
  prev: ClientRoomState,
  patch: ClientStatePatch,
): ClientRoomState {
  const nextWorld =
    patch.currentRound !== undefined ||
    patch.seasonEnded !== undefined ||
    patch.clubs ||
    patch.nationalTeams ||
    patch.players ||
    patch.competitions ||
    patch.fixtures ||
    patch.roundFixtureIds ||
    patch.offers ||
    patch.jobOffers ||
    patch.news
      ? {
          ...prev.world,
          ...(patch.currentRound !== undefined ? { currentRound: patch.currentRound } : {}),
          ...(patch.seasonEnded !== undefined ? { seasonEnded: patch.seasonEnded } : {}),
          ...(patch.clubs ? { clubs: { ...prev.world.clubs, ...patch.clubs } } : {}),
          ...(patch.nationalTeams
            ? {
                nationalTeams: {
                  ...prev.world.nationalTeams,
                  ...patch.nationalTeams,
                },
              }
            : {}),
          ...(patch.players
            ? { players: { ...prev.world.players, ...patch.players } }
            : {}),
          ...(patch.competitions
            ? { competitions: { ...prev.world.competitions, ...patch.competitions } }
            : {}),
          ...(patch.fixtures
            ? { fixtures: { ...prev.world.fixtures, ...patch.fixtures } }
            : {}),
          ...(patch.roundFixtureIds
            ? {
                roundFixtureIds: {
                  ...prev.world.roundFixtureIds,
                  ...patch.roundFixtureIds,
                },
              }
            : {}),
          ...(patch.offers ? { offers: patch.offers } : {}),
          ...(patch.jobOffers ? { jobOffers: patch.jobOffers } : {}),
          ...(patch.news ? { news: patch.news } : {}),
        }
      : prev.world;

  const base: ClientRoomState = {
    ...prev,
    ...(patch.phase !== undefined ? { phase: patch.phase } : {}),
    ...(patch.managers ? { managers: patch.managers } : {}),
    ...(patch.live !== undefined ? { live: patch.live } : {}),
    world: nextWorld,
  };
  return patch.live?.playerEnergies ? applyLiveEnergies(base, patch.live) : base;
}

export function App() {
  const [session, setSession] = useState<SavedSession | null>(null);
  const [savedSession, setSavedSession] = useState<SavedSession | null>(() =>
    loadSavedSession(),
  );
  const [room, setRoom] = useState<ClientRoomState | null>(null);
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [activeTab, setActiveTab] = useState<MainTab>('SQUAD');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const wsRef = useRef<FootbrasWsClient | null>(null);

  const pushToast = (level: ToastMessage['level'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, level, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  useEffect(() => {
    if (!session) return;

    const client = new FootbrasWsClient(session.code, session.token, {
      onStatusChange: (status) => setWsStatus(status),
      onMessage: (msg) => {
        if (msg.type === 'state:sync') {
          setRoom(msg.state);
        } else if (msg.type === 'state:patch') {
          setRoom((prev) => (prev ? applyStatePatch(prev, msg.patch) : prev));
        } else if (msg.type === 'live:tick') {
          setRoom((prev) => (prev ? applyLiveEnergies(prev, msg.live) : prev));
        } else if (msg.type === 'error') {
          pushToast('error', msg.message);
          if (msg.code === 'UNAUTHORIZED' || msg.code === 'KICKED') {
            clearSavedSession();
            setSavedSession(null);
            setSession(null);
            setRoom(null);
          }
        } else if (msg.type === 'toast') {
          pushToast(msg.level, msg.message);
        }
      },
    });
    wsRef.current = client;
    client.connect();

    return () => {
      client.close();
      wsRef.current = null;
    };
  }, [session]);

  const handleAuthenticated = (newSession: SavedSession) => {
    saveSession(newSession);
    setSavedSession(newSession);
    setSession(newSession);
  };

  const handleSend = (msg: ClientMessage) => {
    // Instant optimistic UI updates for zero-lag button feel
    if (msg.type === 'round:toggle_ready') {
      setRoom((prev) => {
        if (!prev) return prev;
        const me = prev.managers[prev.viewerManagerId];
        if (!me) return prev;
        return {
          ...prev,
          managers: {
            ...prev.managers,
            [me.id]: { ...me, ready: msg.ready },
          },
        };
      });
    } else if (msg.type === 'club:update_lineup') {
      setRoom((prev) => {
        if (!prev) return prev;
        const me = prev.managers[prev.viewerManagerId];
        const club = me?.clubId ? prev.world.clubs[me.clubId] : undefined;
        if (!me || !club) return prev;
        return {
          ...prev,
          managers: {
            ...prev.managers,
            [me.id]: { ...me, ready: false },
          },
          world: {
            ...prev.world,
            clubs: {
              ...prev.world.clubs,
              [club.id]: {
                ...club,
                lineup: [...msg.lineup],
                bench: [...msg.bench],
              },
            },
          },
        };
      });
    } else if (msg.type === 'lobby:select_club') {
      setRoom((prev) => {
        if (!prev || prev.phase !== 'LOBBY') return prev;
        const me = prev.managers[prev.viewerManagerId];
        if (!me) return prev;
        const taken = Object.values(prev.managers).some(
          (m) => m.id !== me.id && m.clubId === msg.clubId,
        );
        if (taken) return prev;
        return {
          ...prev,
          managers: {
            ...prev.managers,
            [me.id]: { ...me, clubId: msg.clubId },
          },
        };
      });
    }
    wsRef.current?.send(msg);
  };

  const handleLeave = () => {
    wsRef.current?.close();
    setSession(null);
    setRoom(null);
    setWsStatus('disconnected');
  };

  const viewer = room ? room.managers[room.viewerManagerId] : undefined;
  const pendingHumanOffersCount =
    room && viewer?.clubId
      ? Object.values(room.world.offers).filter(
          (o) =>
            (o.awaitingClubId ?? o.toClubId) === viewer.clubId &&
            o.targetType === 'HUMAN_CLUB' &&
            o.status === 'PENDING',
        ).length
      : 0;

  const pendingJobOffersCount =
    room && viewer
      ? Object.values(room.world.jobOffers ?? {}).filter(
          (jo) => jo.managerId === viewer.id && jo.status === 'PENDING',
        ).length
      : 0;

  return (
    <>
      {!session || !room ? (
        <HomeScreen
          savedSession={savedSession}
          onResumeSession={(s) => setSession(s)}
          onAuthenticated={handleAuthenticated}
        />
      ) : (
        <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
          <TopBar
            room={room}
            wsStatus={wsStatus}
            onSend={handleSend}
            onLeave={handleLeave}
          />

          {room.phase === 'LOBBY' && <LobbyScreen room={room} onSend={handleSend} />}

          {(room.phase === 'MATCHDAY_LIVE' || room.phase === 'POST_MATCH') && (
            <LiveMatchScreen room={room} onSend={handleSend} />
          )}

          {room.phase === 'BETWEEN_ROUNDS' && (
            <main className="mx-auto max-w-7xl px-4 py-5 space-y-5">
              {!viewer?.clubId && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-amber-200">
                  <span>
                    Você está sem clube! Veja as propostas disponíveis na aba Carreira &amp; Seleção.
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('CAREER')}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                  >
                    Ver Propostas
                  </button>
                </div>
              )}

              <nav
                aria-label="Navegação do clube"
                className="flex flex-wrap gap-2 border-b border-slate-800 pb-3"
              >
                <TabButton
                  active={activeTab === 'SQUAD'}
                  onClick={() => setActiveTab('SQUAD')}
                  icon={<Users className="h-4 w-4" />}
                  label="Elenco & Tática"
                />
                <TabButton
                  active={activeTab === 'MARKET'}
                  onClick={() => setActiveTab('MARKET')}
                  icon={<ShoppingBag className="h-4 w-4" />}
                  label="Mercado"
                  badge={pendingHumanOffersCount}
                />
                <TabButton
                  active={activeTab === 'COMPETITIONS'}
                  onClick={() => setActiveTab('COMPETITIONS')}
                  icon={<Trophy className="h-4 w-4" />}
                  label="Competições"
                />
                <TabButton
                  active={activeTab === 'CAREER'}
                  onClick={() => setActiveTab('CAREER')}
                  icon={<Briefcase className="h-4 w-4" />}
                  label="Carreira & Seleção"
                  badge={pendingJobOffersCount}
                />
                <TabButton
                  active={activeTab === 'CLUB'}
                  onClick={() => setActiveTab('CLUB')}
                  icon={<Building2 className="h-4 w-4" />}
                  label="Clube & Notícias"
                />
              </nav>

              {activeTab === 'SQUAD' && <SquadTab room={room} onSend={handleSend} />}
              {activeTab === 'MARKET' && <MarketTab room={room} onSend={handleSend} />}
              {activeTab === 'COMPETITIONS' && <CompetitionsTab room={room} />}
              {activeTab === 'CAREER' && <CareerTab room={room} onSend={handleSend} />}
              {activeTab === 'CLUB' && <ClubTab room={room} onSend={handleSend} />}
            </main>
          )}
        </div>
      )}

      <ToastStack toasts={toasts} />
      <MusicPlayerWidget />
    </>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition cursor-pointer ${
        active
          ? 'bg-emerald-500 text-slate-950 shadow-md'
          : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
      }`}
    >
      {icon}
      <span>{label}</span>
      {badge && badge > 0 ? (
        <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function ToastStack({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 right-4 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded-xl border px-4 py-3 text-xs font-bold shadow-xl ${
            t.level === 'error'
              ? 'border-rose-500/50 bg-rose-950/95 text-rose-100'
              : t.level === 'warning'
                ? 'border-amber-500/50 bg-amber-950/95 text-amber-100'
                : t.level === 'success'
                  ? 'border-emerald-500/50 bg-emerald-950/95 text-emerald-100'
                  : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export default App;
