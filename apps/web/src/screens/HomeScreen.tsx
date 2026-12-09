import { ArrowRight, FileJson, Globe, Play, Shield, Trophy, Users, X } from 'lucide-react';
import { useState } from 'react';
import type { ClubPackData, WorldMode } from '@footbras/shared';
import { EUROPEAN_LEAGUES } from '@footbras/engine';
import { getApiBaseUrl, type SavedSession } from '../lib/ws-client';
import { PackEditorScreen } from './PackEditorScreen';

interface HomeScreenProps {
  savedSession: SavedSession | null;
  onResumeSession: (session: SavedSession) => void;
  onAuthenticated: (session: SavedSession) => void;
}

export function HomeScreen({
  savedSession,
  onResumeSession,
  onAuthenticated,
}: HomeScreenProps) {
  const [createName, setCreateName] = useState('');
  const [createPin, setCreatePin] = useState('');
  const [roomName, setRoomName] = useState('');
  const [worldMode, setWorldMode] = useState<WorldMode>('BRAZIL');
  const [primaryLeagueName, setPrimaryLeagueName] = useState<string>(EUROPEAN_LEAGUES[0]);

  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinPin, setJoinPin] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPackEditor, setShowPackEditor] = useState(false);
  const [customPack, setCustomPack] = useState<ClubPackData | null>(null);

  const apiBase = getApiBaseUrl();

  if (showPackEditor) {
    return (
      <PackEditorScreen
        initialPack={customPack}
        onApplyPack={(pack) => {
          setCustomPack(pack);
          setShowPackEditor(false);
        }}
        onBack={() => setShowPackEditor(false)}
      />
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: roomName.trim() || undefined,
          hostName: createName.trim(),
          hostPin: createPin.trim(),
          customPack: customPack ?? undefined,
          worldMode,
          primaryLeagueName: worldMode === 'EUROPE' ? primaryLeagueName : undefined,
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.code || !data.token) {
        throw new Error(data.error ?? 'Não foi possível criar a sala.');
      }
      onAuthenticated({
        code: data.code,
        token: data.token,
        managerName: createName.trim(),
        roomName: roomName.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar ao servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const cleanCode = joinCode.trim().toUpperCase();
      const res = await fetch(`${apiBase}/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          managerName: joinName.trim(),
          pin: joinPin.trim(),
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.code || !data.token) {
        throw new Error(data.error ?? 'Não foi possível entrar na sala.');
      }
      onAuthenticated({
        code: data.code,
        token: data.token,
        managerName: joinName.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar na sala.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-emerald-950/50 via-slate-950 to-slate-950 px-4 py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Hero */}
        <section className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold text-emerald-300 uppercase tracking-wider">
            <Trophy className="h-3.5 w-3.5" />
            Manager Multiplayer no Navegador
          </div>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-white">
            FOOT<span className="text-emerald-400">BRAS</span> ONLINE
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-slate-300">
            Gerencie seu clube ao mesmo tempo que seus amigos no navegador, sem Parsec e sem revezar o mouse. Séries A, B, C, D, Copa do Brasil, mercado com disputa em tempo real e placar ao vivo sincronizado.
          </p>
        </section>

        {savedSession && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Save recente encontrado
              </p>
              <p className="text-base font-bold text-white">
                Sala <span className="font-mono">{savedSession.code}</span> — Técnico{' '}
                {savedSession.managerName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onResumeSession(savedSession)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              Continuar Carreira
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm font-semibold text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          {/* Create Room */}
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-white">Criar Nova Liga</h2>
                <p className="text-xs text-slate-400">
                  Gere um código para chamar seu amigo
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="create-name"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Seu nome de técnico
                </label>
                <input
                  id="create-name"
                  type="text"
                  required
                  maxLength={24}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Ex: Matheus"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="create-pin"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  PIN secreto (4 dígitos para proteger seu clube)
                </label>
                <input
                  id="create-pin"
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={4}
                  maxLength={8}
                  value={createPin}
                  onChange={(e) => setCreatePin(e.target.value)}
                  placeholder="Ex: 1234"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="room-name"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Nome da liga (opcional)
                </label>
                <input
                  id="room-name"
                  type="text"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={
                    worldMode === 'EUROPE'
                      ? `Ex: ${primaryLeagueName} dos Amigos`
                      : 'Ex: Brasileirão dos Amigos'
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* World Mode Selector: Brasil vs Europa + Champions */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">
                  Modo de Jogo
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWorldMode('BRAZIL')}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      worldMode === 'BRAZIL'
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <p className="text-xs font-black">🇧🇷 Brasil 2026</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Estaduais, Séries A–D, Libertadores
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorldMode('EUROPE')}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      worldMode === 'EUROPE'
                        ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <p className="text-xs font-black flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-sky-400" />
                      Europa + Champions
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Liga Europeia, Copa, UCL &amp; UEL
                    </p>
                  </button>
                </div>

                {worldMode === 'EUROPE' && (
                  <div>
                    <label
                      htmlFor="eu-league"
                      className="block text-[11px] font-bold text-sky-300 mb-1"
                    >
                      Liga Europeia Principal
                    </label>
                    <select
                      id="eu-league"
                      value={primaryLeagueName}
                      onChange={(e) => setPrimaryLeagueName(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-sky-500/40 bg-slate-950 px-3 text-sm font-bold text-white focus:border-sky-400 focus:outline-none"
                    >
                      {EUROPEAN_LEAGUES.map((lg) => (
                        <option key={lg} value={lg}>
                          {lg}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {customPack && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-200 truncate">
                    Pack ativo: {customPack.name} ({customPack.clubs.length} clubes BR)
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomPack(null)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" /> Padrão
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              Criar Sala Online
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Join Room */}
          <form
            onSubmit={handleJoin}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-white">Entrar ou Retomar Save</h2>
                <p className="text-xs text-slate-400">
                  Use o código da sala e seu nome + PIN
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="join-code"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Código da sala
                </label>
                <input
                  id="join-code"
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Ex: FOOT-4821"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="join-name"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Seu nome de técnico
                </label>
                <input
                  id="join-name"
                  type="text"
                  required
                  maxLength={24}
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Mesmo nome se estiver voltando"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="join-pin"
                  className="block text-xs font-bold text-slate-300 mb-1"
                >
                  Seu PIN (4+ dígitos)
                </label>
                <input
                  id="join-pin"
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={4}
                  maxLength={8}
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value)}
                  placeholder="PIN escolhido na entrada"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
            >
              Entrar na Sala
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Pack Editor & Importer Card */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <FileJson className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Editor &amp; Importador de Packs JSON
              </h2>
              <p className="text-xs text-slate-400">
                Edite clubes, divisões, cores e elencos ou importe um arquivo <code className="font-mono text-slate-200">.json</code> personalizado antes de criar a sala.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPackEditor(true)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            <FileJson className="h-4 w-4" />
            {customPack ? 'Editar Pack Personalizado' : 'Abrir Editor de Packs'}
          </button>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400 pt-2">
          <span className="inline-flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-emerald-400" />
            Protegido por PIN e Auto-save por rodada
          </span>
          <span>Estaduais, Séries A–D, Copa do Brasil, Libertadores, Base, Patrocínio &amp; Empréstimos</span>
        </footer>
      </div>
    </main>
  );
}
