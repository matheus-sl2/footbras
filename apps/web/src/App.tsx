import { Building2, ShoppingBag, Trophy, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ClientMessage, ClientRoomState } from '@footbras/shared';
import { TopBar } from './components/TopBar';
import {
  clearSavedSession,
  FootbrasWsClient,
  loadSavedSession,
  saveSession,
  type SavedSession,
} from './lib/ws-client';
import { ClubTab } from './screens/ClubTab';
import { CompetitionsTab } from './screens/CompetitionsTab';
import { HomeScreen } from './screens/HomeScreen';
import { LiveMatchScreen } from './screens/LiveMatchScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { MarketTab } from './screens/MarketTab';
import { SquadTab } from './screens/SquadTab';

type MainTab = 'SQUAD' | 'MARKET' | 'COMPETITIONS' | 'CLUB';

interface ToastMessage {
  id: number;
  level: 'info' | 'success' | 'warning' | 'error';
  text: string;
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
        } else if (msg.type === 'error') {
          pushToast('error', msg.message);
          if (msg.code === 'UNAUTHORIZED') {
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
    wsRef.current?.send(msg);
  };

  const handleLeave = () => {
    wsRef.current?.close();
    setSession(null);
    setRoom(null);
    setWsStatus('disconnected');
  };

  if (!session || !room) {
    return (
      <>
        <HomeScreen
          savedSession={savedSession}
          onResumeSession={(s) => setSession(s)}
          onAuthenticated={handleAuthenticated}
        />
        <ToastStack toasts={toasts} />
      </>
    );
  }

  const viewer = room.managers[room.viewerManagerId];
  const pendingHumanOffersCount = viewer?.clubId
    ? Object.values(room.world.offers).filter(
        (o) =>
          o.toClubId === viewer.clubId &&
          o.targetType === 'HUMAN_CLUB' &&
          o.status === 'PENDING',
      ).length
    : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-12">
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
          {/* Navigation Tabs */}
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
              label="Tabelas & Copa"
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
          {activeTab === 'CLUB' && <ClubTab room={room} onSend={handleSend} />}
        </main>
      )}

      <ToastStack toasts={toasts} />
    </div>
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
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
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
