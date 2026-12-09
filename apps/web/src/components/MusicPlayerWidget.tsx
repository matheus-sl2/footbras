import {
  ChevronDown,
  Link2,
  Music2,
  Pause,
  Play,
  Radio,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  loadSfxPrefs,
  playGoalSound,
  saveSfxPrefs,
  type SfxPrefs,
} from '../lib/sfx';

const MUSIC_STORAGE_KEY = 'footbras_music_prefs_v1';
const DEFAULT_PLAYLIST_ID = 'PLMtaaW-5tuPX64iUrhknWoCqmIQzlKRtS';
const DEFAULT_PLAYLIST_LABEL = 'Nostalgia FIFA / PES / Bomba Patch';

export type MediaSource =
  | { provider: 'youtube'; kind: 'playlist' | 'video'; id: string; label: string }
  | { provider: 'spotify'; kind: 'playlist' | 'album' | 'track'; id: string; label: string };

interface MusicPrefs {
  source: MediaSource;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  minimized: boolean;
}

const DEFAULT_SOURCE: MediaSource = {
  provider: 'youtube',
  kind: 'playlist',
  id: DEFAULT_PLAYLIST_ID,
  label: DEFAULT_PLAYLIST_LABEL,
};

function loadMusicPrefs(): MusicPrefs {
  try {
    const raw = localStorage.getItem(MUSIC_STORAGE_KEY);
    if (!raw) {
      return {
        source: DEFAULT_SOURCE,
        volume: 45,
        muted: false,
        shuffle: true,
        minimized: true,
      };
    }
    const parsed = JSON.parse(raw) as Partial<MusicPrefs>;
    return {
      source: parsed.source?.id ? parsed.source : DEFAULT_SOURCE,
      volume:
        typeof parsed.volume === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.volume)))
          : 45,
      muted: Boolean(parsed.muted),
      shuffle: parsed.shuffle !== false,
      minimized: parsed.minimized !== false,
    };
  } catch {
    return {
      source: DEFAULT_SOURCE,
      volume: 45,
      muted: false,
      shuffle: true,
      minimized: true,
    };
  }
}

function saveMusicPrefs(prefs: MusicPrefs): void {
  try {
    localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function parseMediaUrl(raw: string): MediaSource | null {
  const input = raw.trim();
  if (!input) return null;

  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = url.hostname.toLowerCase();

    // YouTube
    if (host.includes('youtube.com') || host === 'youtu.be') {
      const listId = url.searchParams.get('list');
      if (listId && /^[A-Za-z0-9_-]{10,}$/.test(listId)) {
        return {
          provider: 'youtube',
          kind: 'playlist',
          id: listId,
          label: 'Playlist YouTube Personalizada',
        };
      }
      const videoId =
        host === 'youtu.be'
          ? url.pathname.replace(/^\/+/, '').split('/')[0]
          : url.searchParams.get('v') ||
            (url.pathname.startsWith('/shorts/')
              ? url.pathname.split('/')[2]
              : undefined);
      if (videoId && /^[A-Za-z0-9_-]{6,}$/.test(videoId)) {
        return {
          provider: 'youtube',
          kind: 'video',
          id: videoId,
          label: 'Música YouTube Personalizada',
        };
      }
    }

    // Spotify
    if (host.includes('spotify.com')) {
      const match = url.pathname.match(
        /\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]+)/i,
      );
      if (match) {
        const kind = match[1]!.toLowerCase() as 'playlist' | 'album' | 'track';
        const id = match[2]!;
        return {
          provider: 'spotify',
          kind,
          id,
          label:
            kind === 'playlist'
              ? 'Playlist do Spotify'
              : kind === 'album'
                ? 'Álbum do Spotify'
                : 'Faixa do Spotify',
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

// Minimal YouTube IFrame API typings
interface YtPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  playVideoAt: (index: number) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  setShuffle: (shuffle: boolean) => void;
  setLoop: (loop: boolean) => void;
  loadPlaylist: (opts: { listType: 'playlist'; list: string; index?: number }) => void;
  cuePlaylist: (opts: { listType: 'playlist'; list: string; index?: number }) => void;
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  getPlaylist: () => string[] | null;
  getVideoData: () => { title?: string; author?: string; video_id?: string } | undefined;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement,
        opts: {
          height?: string | number;
          width?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (ev: { target: YtPlayerInstance }) => void;
            onStateChange?: (ev: { data: number; target: YtPlayerInstance }) => void;
            onError?: (ev: { data: number; target: YtPlayerInstance }) => void;
          };
        },
      ) => YtPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

export function MusicPlayerWidget() {
  const [prefs, setPrefs] = useState<MusicPrefs>(() => loadMusicPrefs());
  const [sfx, setSfx] = useState<SfxPrefs>(() => loadSfxPrefs());

  const [ytReady, setYtReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trackTitle, setTrackTitle] = useState<string>('');
  const [customUrl, setCustomUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const hostElRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YtPlayerInstance | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const autoStartOnLoadRef = useRef(false);
  const shuffleInitializedForRef = useRef<string | null>(null);
  const consecutiveErrorsRef = useRef(0);

  useEffect(() => {
    saveMusicPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    saveSfxPrefs(sfx);
  }, [sfx]);

  // Mount YouTube IFrame Player once and keep alive across tabs/minimize
  useEffect(() => {
    if (prefs.source.provider !== 'youtube') {
      if (playerRef.current) {
        try {
          playerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
      setIsPlaying(false);
      return;
    }

    let cancelled = false;

    const loadCurrentSource = (player: YtPlayerInstance, autoplay: boolean) => {
      const src = prefsRef.current.source;
      if (src.provider !== 'youtube') return;
      consecutiveErrorsRef.current = 0;
      shuffleInitializedForRef.current = null;
      setTrackTitle('');

      if (src.kind === 'playlist') {
        if (autoplay) {
          player.loadPlaylist({ listType: 'playlist', list: src.id, index: 0 });
        } else {
          player.cuePlaylist({ listType: 'playlist', list: src.id, index: 0 });
        }
      } else {
        if (autoplay) {
          player.loadVideoById(src.id);
        } else {
          player.cueVideoById(src.id);
        }
      }
    };

    void loadYouTubeIframeApi().then(() => {
      if (cancelled || !hostElRef.current || !window.YT?.Player) return;

      if (playerRef.current) {
        loadCurrentSource(playerRef.current, autoStartOnLoadRef.current);
        autoStartOnLoadRef.current = false;
        return;
      }

      const mountDiv = document.createElement('div');
      hostElRef.current.innerHTML = '';
      hostElRef.current.appendChild(mountDiv);

      const player = new window.YT.Player(mountDiv, {
        height: 1,
        width: 1,
        playerVars: {
          autoplay: 0,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            playerRef.current = ev.target;
            ev.target.setVolume(prefsRef.current.volume);
            if (prefsRef.current.muted) ev.target.mute();
            else ev.target.unMute();
            setYtReady(true);
            loadCurrentSource(ev.target, autoStartOnLoadRef.current);
            autoStartOnLoadRef.current = false;
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            const state = ev.data;
            const src = prefsRef.current.source;

            // 1 = PLAYING, 2 = PAUSED, 5 = CUED, 0 = ENDED
            if (state === 1) {
              consecutiveErrorsRef.current = 0;
              setIsPlaying(true);
              const data = ev.target.getVideoData?.();
              if (data?.title) setTrackTitle(data.title);
            } else if (state === 2 || state === 0 || state === 5) {
              setIsPlaying(false);
            }

            // Apply shuffle & pick random starting track when playlist first loads
            if (
              src.provider === 'youtube' &&
              src.kind === 'playlist' &&
              (state === 5 || state === 1) &&
              shuffleInitializedForRef.current !== src.id
            ) {
              const list = ev.target.getPlaylist?.();
              if (Array.isArray(list) && list.length > 1) {
                shuffleInitializedForRef.current = src.id;
                ev.target.setLoop(true);
                if (prefsRef.current.shuffle) {
                  ev.target.setShuffle(true);
                  if (state === 1) {
                    const randIdx = Math.floor(Math.random() * list.length);
                    ev.target.playVideoAt(randIdx);
                  }
                }
              }
            }

            // Loop single video when ended
            if (state === 0 && src.provider === 'youtube' && src.kind === 'video') {
              ev.target.playVideo();
            }
          },
          onError: (ev) => {
            if (cancelled) return;
            const src = prefsRef.current.source;
            // Skip unembeddable tracks automatically inside playlists (up to 5 retries)
            if (
              src.provider === 'youtube' &&
              src.kind === 'playlist' &&
              consecutiveErrorsRef.current < 5
            ) {
              consecutiveErrorsRef.current += 1;
              try {
                ev.target.nextVideo();
              } catch {
                // ignore
              }
            }
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      cancelled = true;
    };
  }, [prefs.source.provider, prefs.source.kind, prefs.source.id]);

  // Sync volume & mute live to YT player
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ytReady) return;
    try {
      p.setVolume(prefs.volume);
      if (prefs.muted) p.mute();
      else p.unMute();
    } catch {
      // ignore
    }
  }, [prefs.volume, prefs.muted, ytReady]);

  // Sync shuffle toggle live to YT player
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !ytReady || prefs.source.provider !== 'youtube' || prefs.source.kind !== 'playlist') {
      return;
    }
    try {
      p.setShuffle(prefs.shuffle);
      p.setLoop(true);
    } catch {
      // ignore
    }
  }, [prefs.shuffle, ytReady, prefs.source.provider, prefs.source.kind]);

  // Cleanup on full unmount
  useEffect(() => {
    return () => {
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, []);

  const handleTogglePlay = () => {
    const p = playerRef.current;
    if (!p || !ytReady) return;
    if (isPlaying) {
      p.pauseVideo();
      setIsPlaying(false);
      return;
    }
    // On first play of a shuffled playlist, jump directly to a random track!
    if (
      prefs.source.provider === 'youtube' &&
      prefs.source.kind === 'playlist' &&
      prefs.shuffle &&
      !trackTitle
    ) {
      try {
        const list = p.getPlaylist?.();
        p.setShuffle(true);
        p.setLoop(true);
        if (Array.isArray(list) && list.length > 1) {
          const randIdx = Math.floor(Math.random() * list.length);
          p.playVideoAt(randIdx);
          setIsPlaying(true);
          return;
        }
      } catch {
        // fallback below
      }
    }
    p.playVideo();
    setIsPlaying(true);
  };

  const handleNext = () => {
    const p = playerRef.current;
    if (!p || !ytReady) return;
    try {
      p.nextVideo();
      setIsPlaying(true);
    } catch {
      // ignore
    }
  };

  const handlePrev = () => {
    const p = playerRef.current;
    if (!p || !ytReady) return;
    try {
      p.previousVideo();
      setIsPlaying(true);
    } catch {
      // ignore
    }
  };

  const handleSelectNostalgia = () => {
    setUrlError(null);
    autoStartOnLoadRef.current = true;
    setPrefs((prev) => ({
      ...prev,
      source: DEFAULT_SOURCE,
      shuffle: true,
    }));
  };

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseMediaUrl(customUrl);
    if (!parsed) {
      setUrlError(
        'Link não reconhecido. Cole um link de playlist/vídeo do YouTube ou playlist/faixa do Spotify.',
      );
      return;
    }
    setUrlError(null);
    autoStartOnLoadRef.current = true;
    setPrefs((prev) => ({ ...prev, source: parsed }));
    setCustomUrl('');
  };

  const isDefaultPlaylist =
    prefs.source.provider === 'youtube' && prefs.source.id === DEFAULT_PLAYLIST_ID;

  const spotifyEmbedUrl =
    prefs.source.provider === 'spotify'
      ? `https://open.spotify.com/embed/${prefs.source.kind}/${prefs.source.id}?utm_source=generator&theme=0`
      : null;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end">
      {/* Persistent hidden YouTube IFrame container (never unmounts on minimize!) */}
      <div
        ref={hostElRef}
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-10 -right-10 h-1 w-1 opacity-0 overflow-hidden"
      />

      {/* Persistent Spotify iframe (kept mounted when minimized so playback never cuts!) */}
      {spotifyEmbedUrl && prefs.minimized && (
        <div className="pointer-events-none h-0 w-0 overflow-hidden opacity-0">
          <iframe
            title="Spotify Player"
            src={spotifyEmbedUrl}
            width="300"
            height="152"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        </div>
      )}

      {/* MINIMIZED PILL */}
      {prefs.minimized ? (
        <div className="flex items-center gap-1.5 rounded-2xl border border-emerald-500/40 bg-slate-900/95 px-2.5 py-2 shadow-2xl backdrop-blur">
          <button
            type="button"
            onClick={() => setPrefs((prev) => ({ ...prev, minimized: false }))}
            className="flex items-center gap-2 pr-1 text-left cursor-pointer group"
            title="Abrir Rádio Footbras"
          >
            <span
              className={`relative flex h-8 w-8 items-center justify-center rounded-xl ${
                isPlaying
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-emerald-400 group-hover:bg-slate-700'
              }`}
            >
              <Music2 className="h-4 w-4" />
              {isPlaying && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-lime-300 animate-ping" />
              )}
            </span>
            <div className="max-w-[130px] leading-tight">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                Rádio Footbras
              </p>
              <p className="truncate text-[11px] font-bold text-slate-200">
                {prefs.source.provider === 'spotify'
                  ? prefs.source.label
                  : trackTitle || (isPlaying ? 'Tocando...' : 'Clique p/ ouvir')}
              </p>
            </div>
          </button>

          {prefs.source.provider === 'youtube' && (
            <>
              <button
                type="button"
                disabled={!ytReady}
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pausar música' : 'Tocar música'}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              {prefs.source.kind === 'playlist' && (
                <button
                  type="button"
                  disabled={!ytReady}
                  onClick={handleNext}
                  aria-label="Próxima música"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setPrefs((prev) => ({ ...prev, muted: !prev.muted }))}
                aria-label={prefs.muted ? 'Ativar som' : 'Silenciar música'}
                className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                  prefs.muted
                    ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {prefs.muted || prefs.volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
            </>
          )}
        </div>
      ) : (
        /* EXPANDED FLOATING WINDOW */
        <section
          aria-label="Rádio e Sons do Footbras"
          className="w-[320px] sm:w-[345px] rounded-2xl border border-slate-700 bg-slate-900/98 text-slate-100 shadow-2xl backdrop-blur overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                Rádio &amp; Som Footbras
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPrefs((prev) => ({ ...prev, minimized: true }))}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
              title="Minimizar player"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Minimizar
            </button>
          </div>

          <div className="p-3.5 space-y-3.5">
            {/* YouTube Controls Mode */}
            {prefs.source.provider === 'youtube' ? (
              <div className="space-y-3">
                {/* Now Playing Display */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold uppercase tracking-wider text-emerald-400 truncate">
                      {prefs.source.label}
                    </span>
                    {prefs.source.kind === 'playlist' && prefs.shuffle && (
                      <span className="rounded bg-lime-400/15 px-1.5 py-0.5 font-black text-lime-300 shrink-0">
                        Aleatório
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs font-extrabold text-white">
                    {trackTitle ||
                      (ytReady
                        ? 'Pronto — aperte Play para iniciar'
                        : 'Conectando ao YouTube...')}
                  </p>
                </div>

                {/* Transport Buttons */}
                <div className="flex items-center justify-center gap-2">
                  {prefs.source.kind === 'playlist' && (
                    <button
                      type="button"
                      disabled={!ytReady}
                      onClick={handlePrev}
                      aria-label="Música anterior"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!ytReady}
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                    className="flex h-10 px-5 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-4 w-4" /> Pausar
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" /> Tocar
                      </>
                    )}
                  </button>

                  {prefs.source.kind === 'playlist' && (
                    <>
                      <button
                        type="button"
                        disabled={!ytReady}
                        onClick={handleNext}
                        aria-label="Próxima música"
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPrefs((prev) => ({ ...prev, shuffle: !prev.shuffle }))
                        }
                        aria-label="Alternar modo aleatório"
                        title={prefs.shuffle ? 'Aleatório ligado' : 'Aleatório desligado'}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer ${
                          prefs.shuffle
                            ? 'bg-lime-400/20 border border-lime-400/50 text-lime-300'
                            : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                        }`}
                      >
                        <Shuffle className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>

                {/* Music Volume + Mute */}
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, muted: !prev.muted }))}
                    aria-label={prefs.muted ? 'Desmutar música' : 'Silenciar música'}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer ${
                      prefs.muted
                        ? 'bg-rose-500/25 text-rose-300'
                        : 'bg-slate-800 text-emerald-400 hover:bg-slate-700'
                    }`}
                  >
                    {prefs.muted || prefs.volume === 0 ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    aria-label="Volume da música"
                    value={prefs.muted ? 0 : prefs.volume}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setPrefs((prev) => ({
                        ...prev,
                        volume: next,
                        muted: next === 0,
                      }));
                    }}
                    className="w-full h-2 accent-emerald-500 cursor-pointer"
                  />
                  <span className="w-9 text-right font-mono text-[11px] font-bold text-slate-300 tabular-nums">
                    {prefs.muted ? 'Mudo' : `${prefs.volume}%`}
                  </span>
                </div>
              </div>
            ) : (
              /* Spotify Embed Mode */
              <div className="space-y-2">
                {spotifyEmbedUrl && (
                  <iframe
                    title="Spotify Player"
                    src={spotifyEmbedUrl}
                    width="100%"
                    height="152"
                    className="rounded-xl border border-slate-800"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  />
                )}
                <p className="text-[10px] text-slate-400">
                  No Spotify, o volume é controlado na aba do navegador. Para ter slider de volume e modo aleatório integrados, use a playlist do YouTube.
                </p>
              </div>
            )}

            {/* Playlist Selection: Nostalgia Preset + Custom URL */}
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={handleSelectNostalgia}
                className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                  isDefaultPlaylist
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                }`}
              >
                🎵 {DEFAULT_PLAYLIST_LABEL} {isDefaultPlaylist ? '(Ativa)' : ''}
              </button>

              <form onSubmit={handleApplyCustomUrl} className="flex gap-1.5">
                <div className="relative flex-1">
                  <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) => {
                      setCustomUrl(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    placeholder="Colar link YouTube ou Spotify..."
                    aria-label="Colar link de playlist do YouTube ou Spotify"
                    className="w-full min-h-[36px] rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-2 text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[36px] rounded-xl bg-sky-500 px-3 text-[11px] font-black text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  Tocar
                </button>
              </form>
              {urlError && (
                <p className="text-[11px] font-semibold text-rose-300">{urlError}</p>
              )}
            </div>

            {/* Match Sound Effects (Whistle & Goal) */}
            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300">
                  Efeitos da Partida (Apito &amp; Gol)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => playGoalSound()}
                    className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
                    title="Testar som de gol"
                  >
                    Testar ⚽
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSfx((prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-black cursor-pointer ${
                      sfx.enabled
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {sfx.enabled ? 'LIGADO' : 'MUDO'}
                  </button>
                </div>
              </div>

              {sfx.enabled && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">Vol. SFX</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={10}
                    aria-label="Volume dos efeitos sonoros"
                    value={sfx.volume}
                    onChange={(e) =>
                      setSfx((prev) => ({ ...prev, volume: Number(e.target.value) }))
                    }
                    className="w-full h-1.5 accent-sky-400 cursor-pointer"
                  />
                  <span className="w-8 text-right font-mono text-[10px] text-slate-400 tabular-nums">
                    {sfx.volume}%
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
