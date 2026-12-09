import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileJson,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClubPackData,
  DivisionId,
  PackClubEntry,
  PackForeignClubEntry,
  PackPlayerEntry,
  Position,
} from '@footbras/shared';
import { validateClubPack } from '@footbras/shared';
import { ClubBadge } from '../components/ClubBadge';
import { getApiBaseUrl } from '../lib/ws-client';

interface PackEditorScreenProps {
  initialPack: ClubPackData | null;
  onApplyPack: (pack: ClubPackData) => void;
  onBack: () => void;
}

type ClubFilter = 'ALL_BR' | DivisionId | 'FOREIGN';
type SelectedTarget = { kind: 'BR'; index: number } | { kind: 'FOREIGN'; index: number };

const POSITIONS: Position[] = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'];

export function PackEditorScreen({
  initialPack,
  onApplyPack,
  onBack,
}: PackEditorScreenProps) {
  const [pack, setPack] = useState<ClubPackData | null>(
    initialPack ? structuredClone(initialPack) : null,
  );
  const [loading, setLoading] = useState(!initialPack);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const [filter, setFilter] = useState<ClubFilter>('ALL_BR');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SelectedTarget | null>({ kind: 'BR', index: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialPack) return;
    let active = true;
    const apiBase = getApiBaseUrl();
    fetch(`${apiBase}/api/packs/default`)
      .then((r) => {
        if (!r.ok) throw new Error('Não foi possível carregar o pacote padrão.');
        return r.json() as Promise<ClubPackData>;
      })
      .then((data) => {
        if (!active) return;
        setPack(data);
        setSelected(data.clubs.length > 0 ? { kind: 'BR', index: 0 } : null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Erro ao carregar pacote.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialPack]);

  const validation = useMemo(() => {
    if (!pack) return { valid: false, errors: ['Carregando...'] };
    return validateClubPack(pack);
  }, [pack]);

  const divisionCounts = useMemo(() => {
    const counts: Record<DivisionId, number> = { A: 0, B: 0, C: 0, D: 0 };
    if (!pack) return counts;
    for (const c of pack.clubs) {
      if (counts[c.division] !== undefined) counts[c.division]++;
    }
    return counts;
  }, [pack]);

  const filteredList = useMemo(() => {
    if (!pack) return [];
    const q = search.trim().toLowerCase();
    if (filter === 'FOREIGN') {
      return (pack.foreignClubs ?? [])
        .map((club, index) => ({ kind: 'FOREIGN' as const, index, club }))
        .filter(({ club }) => {
          if (!q) return true;
          return (
            club.name.toLowerCase().includes(q) ||
            club.shortName.toLowerCase().includes(q) ||
            club.country.toLowerCase().includes(q) ||
            (club.leagueName ?? '').toLowerCase().includes(q)
          );
        });
    }
    return pack.clubs
      .map((club, index) => ({ kind: 'BR' as const, index, club }))
      .filter(({ club }) => (filter === 'ALL_BR' ? true : club.division === filter))
      .filter(({ club }) => {
        if (!q) return true;
        return (
          club.name.toLowerCase().includes(q) ||
          club.shortName.toLowerCase().includes(q) ||
          club.state.toLowerCase().includes(q)
        );
      });
  }, [pack, filter, search]);

  const activeBrClub =
    pack && selected?.kind === 'BR' ? pack.clubs[selected.index] : undefined;
  const activeForeignClub =
    pack && selected?.kind === 'FOREIGN'
      ? (pack.foreignClubs ?? [])[selected.index]
      : undefined;
  const activeClub = activeBrClub ?? activeForeignClub;

  const updateBrClub = (index: number, patch: Partial<PackClubEntry>) => {
    setPack((prev) => {
      if (!prev) return prev;
      const clubs = [...prev.clubs];
      clubs[index] = { ...clubs[index]!, ...patch };
      return { ...prev, clubs };
    });
  };

  const updateForeignClub = (index: number, patch: Partial<PackForeignClubEntry>) => {
    setPack((prev) => {
      if (!prev) return prev;
      const foreignClubs = [...(prev.foreignClubs ?? [])];
      foreignClubs[index] = { ...foreignClubs[index]!, ...patch };
      return { ...prev, foreignClubs };
    });
  };

  const updateActivePlayers = (updater: (players: PackPlayerEntry[]) => PackPlayerEntry[]) => {
    if (!selected || !pack) return;
    if (selected.kind === 'BR') {
      const current = pack.clubs[selected.index]?.players ?? [];
      updateBrClub(selected.index, { players: updater([...current]) });
    } else {
      const current = (pack.foreignClubs ?? [])[selected.index]?.players ?? [];
      updateForeignClub(selected.index, { players: updater([...current]) });
    }
  };

  const handleAddClub = () => {
    if (!pack) return;
    const div: DivisionId =
      filter === 'A' || filter === 'B' || filter === 'C' || filter === 'D' ? filter : 'D';
    const newId = `custom-${Date.now().toString(36)}`;
    const newClub: PackClubEntry = {
      id: newId,
      name: 'Novo Clube FC',
      shortName: 'NOV',
      state: 'SP',
      country: 'BR',
      division: div,
      primaryColor: '#10B981',
      secondaryColor: '#FFFFFF',
      reputation: 60,
      stadiumName: 'Arena Nova',
      stadiumCapacity: 25000,
      initialCash: 5_000_000,
      players: [],
    };
    const nextIndex = pack.clubs.length;
    setPack({ ...pack, clubs: [...pack.clubs, newClub] });
    setFilter(div);
    setSelected({ kind: 'BR', index: nextIndex });
  };

  const handleDeleteActiveClub = () => {
    if (!pack || !selected) return;
    if (selected.kind === 'BR') {
      const next = pack.clubs.filter((_, idx) => idx !== selected.index);
      setPack({ ...pack, clubs: next });
      setSelected(next.length > 0 ? { kind: 'BR', index: 0 } : null);
    } else {
      const next = (pack.foreignClubs ?? []).filter((_, idx) => idx !== selected.index);
      setPack({ ...pack, foreignClubs: next });
      setSelected(next.length > 0 ? { kind: 'FOREIGN', index: 0 } : null);
    }
  };

  const handleAddPlayer = () => {
    updateActivePlayers((list) => [
      {
        name: 'Novo Jogador',
        nationality: activeClub?.country ?? 'BR',
        position: 'MEI',
        age: 22,
        strength: 70,
      },
      ...list,
    ]);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const check = validateClubPack(parsed);
        if (!check.valid || !check.pack) {
          setImportFeedback(`Arquivo importado com avisos: ${check.errors.slice(0, 2).join(' ')}`);
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.clubs)) {
            setPack(parsed as ClubPackData);
            setSelected({ kind: 'BR', index: 0 });
          }
          return;
        }
        setPack(check.pack);
        setSelected(check.pack.clubs.length > 0 ? { kind: 'BR', index: 0 } : null);
        setImportFeedback(
          `Pack "${check.pack.name}" importado com sucesso (${check.pack.clubs.length} clubes BR)!`,
        );
      } catch {
        setImportFeedback('Erro: o arquivo selecionado não é um JSON válido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportJson = () => {
    if (!pack) return;
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'footbras-pack'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <p className="text-sm font-bold text-slate-300">Carregando base de clubes...</p>
      </main>
    );
  }

  if (loadError || !pack) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm font-bold text-rose-300">{loadError ?? 'Erro ao carregar editor.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white cursor-pointer"
        >
          Voltar
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 pb-12">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/95 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>
            <div>
              <h1 className="flex items-center gap-2 text-base font-black text-white">
                <FileJson className="h-4 w-4 text-emerald-400" />
                Editor &amp; Importador de Packs JSON
              </h1>
              <p className="text-[11px] text-slate-400">
                Personalize clubes, divisões, cores e elencos para jogar com seus amigos
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" /> Importar JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" /> Exportar JSON
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onApplyPack(pack)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" /> Usar na Nova Liga
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-5 space-y-4">
        {/* Pack metadata & live validation */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Nome do Pack
              </label>
              <input
                type="text"
                value={pack.name}
                onChange={(e) => setPack({ ...pack, name: e.target.value })}
                className="mt-0.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Versão
              </label>
              <input
                type="text"
                value={pack.version}
                onChange={(e) => setPack({ ...pack, version: e.target.value })}
                className="mt-0.5 w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['A', 'B', 'C', 'D'] as const).map((div) => (
              <span
                key={div}
                className={`rounded-lg border px-2.5 py-1 font-bold tabular-nums ${
                  divisionCounts[div] >= 4 && divisionCounts[div] % 2 === 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                }`}
              >
                Série {div}: {divisionCounts[div]}
              </span>
            ))}
            <span className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 font-bold text-slate-300 tabular-nums">
              Estrangeiros: {pack.foreignClubs?.length ?? 0}
            </span>
          </div>
        </section>

        {importFeedback && (
          <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 px-4 py-2.5 text-xs font-semibold text-sky-200">
            {importFeedback}
          </div>
        )}

        {!validation.valid && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 space-y-1">
            <p className="font-black flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-400" />
              Corrija os erros abaixo antes de usar este pack:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {validation.errors.slice(0, 5).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Main 2-column editor */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Club List */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-3 space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar clube..."
                className="w-full min-h-[38px] rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL_BR', label: 'BR' },
                  { id: 'A', label: 'Série A' },
                  { id: 'B', label: 'Série B' },
                  { id: 'C', label: 'Série C' },
                  { id: 'D', label: 'Série D' },
                  { id: 'FOREIGN', label: 'Estrang.' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    filter === tab.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddClub}
              className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Adicionar Clube Brasileiro
            </button>

            <div className="max-h-[540px] overflow-y-auto space-y-1 pr-1">
              {filteredList.map((item) => {
                const isActive =
                  selected?.kind === item.kind && selected.index === item.index;
                return (
                  <button
                    key={`${item.kind}-${item.club.id}-${item.index}`}
                    type="button"
                    onClick={() => setSelected({ kind: item.kind, index: item.index })}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                      isActive
                        ? 'bg-emerald-500/20 border border-emerald-400/50 text-white'
                        : 'border border-transparent hover:bg-slate-800/70 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ClubBadge
                        shortName={item.club.shortName}
                        primaryColor={item.club.primaryColor}
                        secondaryColor={item.club.secondaryColor}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="font-bold truncate">{item.club.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {item.kind === 'BR'
                            ? `Série ${item.club.division} • ${item.club.state}`
                            : `${item.club.leagueName ?? 'Ext'} (${item.club.country})`}{' '}
                          • {(item.club.players?.length ?? 0) > 0 ? `${item.club.players!.length} jog.` : 'Auto'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-emerald-400">
                      {item.club.reputation}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right: Selected Club & Squad Editor */}
          <section className="lg:col-span-8 space-y-4">
            {activeClub && selected ? (
              <>
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ClubBadge
                        shortName={activeClub.shortName}
                        primaryColor={activeClub.primaryColor}
                        secondaryColor={activeClub.secondaryColor}
                        size="lg"
                      />
                      <div>
                        <h2 className="text-lg font-black text-white">{activeClub.name}</h2>
                        <p className="text-xs font-mono text-slate-400">ID: {activeClub.id}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDeleteActiveClub}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Excluir Clube
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Nome do Clube
                      </label>
                      <input
                        type="text"
                        value={activeClub.name}
                        onChange={(e) =>
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { name: e.target.value })
                            : updateForeignClub(selected.index, { name: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Sigla (3 letras)
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={activeClub.shortName}
                        onChange={(e) =>
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { shortName: e.target.value.toUpperCase() })
                            : updateForeignClub(selected.index, { shortName: e.target.value.toUpperCase() })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-white uppercase"
                      />
                    </div>

                    {selected.kind === 'BR' && activeBrClub ? (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                          Divisão / Estado
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={activeBrClub.division}
                            onChange={(e) =>
                              updateBrClub(selected.index, {
                                division: e.target.value as DivisionId,
                              })
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs font-bold text-white"
                          >
                            <option value="A">Série A</option>
                            <option value="B">Série B</option>
                            <option value="C">Série C</option>
                            <option value="D">Série D</option>
                          </select>
                          <input
                            type="text"
                            maxLength={2}
                            value={activeBrClub.state}
                            onChange={(e) =>
                              updateBrClub(selected.index, {
                                state: e.target.value.toUpperCase(),
                              })
                            }
                            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs font-mono font-bold text-white uppercase"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                          País (ISO)
                        </label>
                        <input
                          type="text"
                          maxLength={3}
                          value={activeForeignClub?.country ?? ''}
                          onChange={(e) =>
                            updateForeignClub(selected.index, {
                              country: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono font-bold text-white uppercase"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Cor Primária &amp; Secundária
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={activeClub.primaryColor}
                          onChange={(e) =>
                            selected.kind === 'BR'
                              ? updateBrClub(selected.index, { primaryColor: e.target.value })
                              : updateForeignClub(selected.index, { primaryColor: e.target.value })
                          }
                          className="h-9 w-12 rounded border border-slate-700 bg-slate-950 cursor-pointer"
                        />
                        <input
                          type="color"
                          value={activeClub.secondaryColor}
                          onChange={(e) =>
                            selected.kind === 'BR'
                              ? updateBrClub(selected.index, { secondaryColor: e.target.value })
                              : updateForeignClub(selected.index, { secondaryColor: e.target.value })
                          }
                          className="h-9 w-12 rounded border border-slate-700 bg-slate-950 cursor-pointer"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Reputação (30–99)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={99}
                        value={activeClub.reputation}
                        onChange={(e) => {
                          const val = Math.max(30, Math.min(99, Number(e.target.value) || 50));
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { reputation: val })
                            : updateForeignClub(selected.index, { reputation: val });
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Caixa Inicial (R$)
                      </label>
                      <input
                        type="number"
                        min={100000}
                        step={500000}
                        value={activeClub.initialCash}
                        onChange={(e) => {
                          const val = Math.max(100000, Number(e.target.value) || 1000000);
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { initialCash: val })
                            : updateForeignClub(selected.index, { initialCash: val });
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Nome do Estádio
                      </label>
                      <input
                        type="text"
                        value={activeClub.stadiumName}
                        onChange={(e) =>
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { stadiumName: e.target.value })
                            : updateForeignClub(selected.index, { stadiumName: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Capacidade
                      </label>
                      <input
                        type="number"
                        min={5000}
                        max={100000}
                        step={1000}
                        value={activeClub.stadiumCapacity}
                        onChange={(e) => {
                          const val = Math.max(5000, Math.min(100000, Number(e.target.value) || 20000));
                          selected.kind === 'BR'
                            ? updateBrClub(selected.index, { stadiumCapacity: val })
                            : updateForeignClub(selected.index, { stadiumCapacity: val });
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Squad Editor */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
                  <div className="border-b border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white">
                        Elenco Personalizado ({activeClub.players?.length ?? 0} jogadores)
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {(activeClub.players?.length ?? 0) < 11
                          ? 'Com menos de 11 jogadores definidos, o motor gera o elenco completo automaticamente.'
                          : 'Este elenco personalizado será usado integralmente ao iniciar a liga.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddPlayer}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Adicionar Jogador
                    </button>
                  </div>

                  {(activeClub.players?.length ?? 0) > 0 && (
                    <div className="overflow-x-auto max-h-[380px]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-slate-950 text-[10px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2 px-2">Pos</th>
                            <th className="py-2 px-2">Nome</th>
                            <th className="py-2 px-2">Nac</th>
                            <th className="py-2 px-2">Idade</th>
                            <th className="py-2 px-2">Força</th>
                            <th className="py-2 px-2 text-right">Remover</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(activeClub.players ?? []).map((pl, idx) => (
                            <tr key={`${pl.id ?? pl.name}-${idx}`} className="border-b border-slate-800/70">
                              <td className="py-1.5 px-2">
                                <select
                                  value={pl.position}
                                  onChange={(e) =>
                                    updateActivePlayers((list) => {
                                      list[idx] = { ...list[idx]!, position: e.target.value as Position };
                                      return list;
                                    })
                                  }
                                  className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs font-bold text-white"
                                >
                                  {POSITIONS.map((pos) => (
                                    <option key={pos} value={pos}>
                                      {pos}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={pl.name}
                                  onChange={(e) =>
                                    updateActivePlayers((list) => {
                                      list[idx] = { ...list[idx]!, name: e.target.value };
                                      return list;
                                    })
                                  }
                                  className="w-full min-w-[140px] rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  maxLength={3}
                                  value={pl.nationality ?? 'BR'}
                                  onChange={(e) =>
                                    updateActivePlayers((list) => {
                                      list[idx] = {
                                        ...list[idx]!,
                                        nationality: e.target.value.toUpperCase(),
                                      };
                                      return list;
                                    })
                                  }
                                  className="w-12 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs font-mono text-white uppercase"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min={16}
                                  max={42}
                                  value={pl.age}
                                  onChange={(e) =>
                                    updateActivePlayers((list) => {
                                      list[idx] = {
                                        ...list[idx]!,
                                        age: Math.max(16, Math.min(42, Number(e.target.value) || 20)),
                                      };
                                      return list;
                                    })
                                  }
                                  className="w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-white tabular-nums"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min={40}
                                  max={99}
                                  value={pl.strength}
                                  onChange={(e) =>
                                    updateActivePlayers((list) => {
                                      list[idx] = {
                                        ...list[idx]!,
                                        strength: Math.max(40, Math.min(99, Number(e.target.value) || 65)),
                                      };
                                      return list;
                                    })
                                  }
                                  className="w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs font-black text-emerald-400 tabular-nums"
                                />
                              </td>
                              <td className="py-1.5 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActivePlayers((list) => list.filter((_, i) => i !== idx))
                                  }
                                  className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                                  aria-label={`Remover ${pl.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center text-xs text-slate-400">
                Selecione um clube na lista à esquerda para editar.
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
