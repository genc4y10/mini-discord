import { useState } from 'react';
import {
  Gamepad2,
  Trophy,
  Users,
  Plus,
  Play,
  LogOut,
  Bot,
  Spade,
  LayoutGrid,
  Menu,
  RefreshCw,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { ChatIdleGames, type MiniGameTab } from './ChatIdleGames';
import { PistiTable } from './PistiTable';
import { Okey101Table } from './Okey101Table';
import {
  GAME_LABELS,
  type ActiveGameClientState,
  type GameId,
  type GameLobbySummary,
  type LeaderboardResponse,
  type LobbyGameId,
  type MiniGameId,
} from '../lib/gameTypes';
import type { UserProfile } from '../types';

export type GamesSection = 'lobbies' | 'mini' | 'leaderboard';

interface GamesHubProps {
  currentUser: UserProfile;
  section: GamesSection;
  miniGameTab: MiniGameTab;
  onChangeMiniGameTab: (tab: MiniGameTab) => void;
  onChangeSection: (section: GamesSection) => void;
  lobbies: GameLobbySummary[];
  activeGameState: ActiveGameClientState | null;
  leaderboard: LeaderboardResponse | null;
  loadingLeaderboard: boolean;
  gameError: string;
  onRefreshLeaderboard: () => void;
  onScoreSubmit: (game: MiniGameId, score: number, won?: boolean) => void;
  onCreateLobby: (payload: {
    gameType: LobbyGameId;
    title: string;
    maxPlayers: 2 | 4;
    teamMode: boolean;
  }) => void;
  onJoinLobby: (lobbyId: string, seatIndex?: number) => void;
  onSwitchSeat: (lobbyId: string, seatIndex: number) => void;
  onLeaveLobby: (lobbyId: string) => void;
  onStartLobby: (lobbyId: string, fillWithBots: boolean) => void;
  onRematchLobby: (lobbyId: string) => void;
  onPistiPlay: (lobbyId: string, cardId: string) => void;
  onOkeyDraw: (lobbyId: string, from: 'deck' | 'discard') => void;
  onOkeyOpen: (lobbyId: string, melds: string[][], openKind: 'series' | 'pairs') => void;
  onOkeyLayoff: (lobbyId: string, meldId: string, tileId: string) => void;
  onOkeyDiscard: (lobbyId: string, tileId: string) => void;
  onOpenMobileNav: () => void;
}

const SCOREBOARD_TABS: Array<{ id: 'overall' | GameId; label: string }> = [
  { id: 'overall', label: 'Genel' },
  { id: 'pisti', label: 'Pişti' },
  { id: 'okey101', label: '101 Okey' },
  { id: 'reflex', label: 'Refleks' },
  { id: 'snake', label: 'Yılan' },
  { id: 'xox', label: 'XOX' },
  { id: 'jump', label: 'Zıpla' },
];

export function GamesHub({
  currentUser,
  section,
  miniGameTab,
  onChangeMiniGameTab,
  onChangeSection,
  lobbies,
  activeGameState,
  leaderboard,
  loadingLeaderboard,
  gameError,
  onRefreshLeaderboard,
  onScoreSubmit,
  onCreateLobby,
  onJoinLobby,
  onSwitchSeat,
  onLeaveLobby,
  onStartLobby,
  onRematchLobby,
  onPistiPlay,
  onOkeyDraw,
  onOkeyOpen,
  onOkeyLayoff,
  onOkeyDiscard,
  onOpenMobileNav,
}: GamesHubProps) {
  const [boardTab, setBoardTab] = useState<'overall' | GameId>('overall');
  const [lobbyGameType, setLobbyGameType] = useState<LobbyGameId>('pisti');
  const [lobbyMaxPlayers, setLobbyMaxPlayers] = useState<2 | 4>(4);
  const [lobbyTeamMode, setLobbyTeamMode] = useState(true);
  const [lobbyTitle, setLobbyTitle] = useState('');

  const myWaitingLobby =
    lobbies.find(
      (l) => l.status === 'waiting' && l.seats.some((s) => s.userId === currentUser.id && !s.isBot)
    ) ?? null;

  // If the user is actively in a playing/finished Pişti or 101 Okey table, render it full screen
  if (activeGameState && section === 'lobbies') {
    return (
      <div className="flex-1 min-w-0 h-full flex flex-col bg-[#343B4A]">
        {activeGameState.gameType === 'pisti' ? (
          <PistiTable
            state={activeGameState}
            onPlayCard={(cardId) => onPistiPlay(activeGameState.lobbyId, cardId)}
            onRematch={() => onRematchLobby(activeGameState.lobbyId)}
            onLeave={() => onLeaveLobby(activeGameState.lobbyId)}
            errorText={gameError}
          />
        ) : (
          <Okey101Table
            state={activeGameState}
            onDraw={(from) => onOkeyDraw(activeGameState.lobbyId, from)}
            onOpenMelds={(melds, openKind) => onOkeyOpen(activeGameState.lobbyId, melds, openKind)}
            onLayoff={(meldId, tileId) => onOkeyLayoff(activeGameState.lobbyId, meldId, tileId)}
            onDiscard={(tileId) => onOkeyDiscard(activeGameState.lobbyId, tileId)}
            onRematch={() => onRematchLobby(activeGameState.lobbyId)}
            onLeave={() => onLeaveLobby(activeGameState.lobbyId)}
            errorText={gameError}
          />
        )}
      </div>
    );
  }

  const miniLeaderboardGame: GameId =
    miniGameTab === 'idle' ? 'reflex' : miniGameTab;
  const miniLeaderboardRows = leaderboard?.games[miniLeaderboardGame]?.slice(0, 5) ?? [];

  const handleCreateSubmit = () => {
    const maxP: 2 | 4 = lobbyGameType === 'okey101' ? 4 : lobbyMaxPlayers;
    onCreateLobby({
      gameType: lobbyGameType,
      title: lobbyTitle.trim(),
      maxPlayers: maxP,
      teamMode: maxP === 4 ? lobbyTeamMode : false,
    });
    setLobbyTitle('');
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[#343B4A]">
      {/* Header */}
      <header className="min-h-13 shrink-0 px-3 sm:px-5 pt-[env(safe-area-inset-top)] border-b border-[#444D61] bg-[#343B4A] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Menüyü aç"
            className="min-[520px]:hidden p-1.5 -ml-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Gamepad2 className="w-4 h-4 text-[#A8B8FF] shrink-0" />
          <h1 className="text-sm sm:text-[15px] font-semibold text-white truncate">
            {section === 'lobbies'
              ? 'Oyun Lobileri · Pişti & 101 Okey'
              : section === 'mini'
                ? 'Küçük Oyunlar'
                : 'Skor Tablosu'}
          </h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeSection('lobbies')}
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
              section === 'lobbies'
                ? 'bg-[#5B73E8] text-white keep-white'
                : 'bg-[#2D3341] text-[#D1D8E5] hover:bg-[#3D4557]'
            }`}
          >
            <Spade className="w-3 h-3" />
            <span>Lobiler</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSection('mini')}
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
              section === 'mini'
                ? 'bg-[#5B73E8] text-white keep-white'
                : 'bg-[#2D3341] text-[#D1D8E5] hover:bg-[#3D4557]'
            }`}
          >
            <Gamepad2 className="w-3 h-3" />
            <span>Küçük</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSection('leaderboard')}
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
              section === 'leaderboard'
                ? 'bg-[#5B73E8] text-white keep-white'
                : 'bg-[#2D3341] text-[#D1D8E5] hover:bg-[#3D4557]'
            }`}
          >
            <Trophy className="w-3 h-3" />
            <span>Skorlar</span>
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto chat-scroll p-3 sm:p-5">
        {section === 'lobbies' && (
          <div className="max-w-5xl mx-auto space-y-5">
            {gameError && (
              <div className="px-3 py-2 rounded-xl bg-red-500/20 border border-red-400/40 text-xs text-red-100">
                {gameError}
              </div>
            )}

            {/* Active Waiting Lobby Room */}
            {myWaitingLobby && (
              <section className="rounded-2xl bg-gradient-to-br from-[#233238] to-[#2D3341] border-2 border-[#5B73E8]/60 p-4 sm:p-5 space-y-4 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-bold text-white">{myWaitingLobby.title}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#5B73E8]/25 border border-[#5B73E8]/45 text-[#E5EAFF]">
                        {GAME_LABELS[myWaitingLobby.gameType]}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-200">
                        {myWaitingLobby.teamMode
                          ? '2v2 Takımlı'
                          : `${myWaitingLobby.maxPlayers} Kişilik`}
                      </span>
                    </div>
                    <p className="text-xs text-[#B0BACB] mt-0.5">
                      Boş bir koltuğa tıklayarak yerinizi veya takımınızı değiştirebilirsiniz.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLeaveLobby(myWaitingLobby.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#343B4A] hover:bg-red-500/25 hover:text-red-100 border border-[#444D61] text-xs font-medium text-[#E5EAF2]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Masadan ayrıl</span>
                  </button>
                </div>

                {/* Seats grid */}
                <div
                  className={`grid gap-2.5 ${
                    myWaitingLobby.maxPlayers === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  {myWaitingLobby.seats.map((seat) => {
                    const isMe = seat.userId === currentUser.id;
                    const occupied = Boolean(seat.userId) || seat.isBot;
                    return (
                      <button
                        key={seat.seatIndex}
                        type="button"
                        disabled={occupied}
                        onClick={() => onSwitchSeat(myWaitingLobby.id, seat.seatIndex)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          isMe
                            ? 'bg-[#5B73E8]/20 border-[#5B73E8] ring-1 ring-[#5B73E8]'
                            : occupied
                              ? 'bg-[#232732] border-[#444D61]'
                              : 'bg-[#232732]/60 border-dashed border-[#5B667F] hover:border-emerald-400 hover:bg-emerald-500/10 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <span className="text-[10.5px] font-semibold text-[#B0BACB]">
                            Koltuk {seat.seatIndex + 1}
                          </span>
                          {seat.team && (
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                                seat.team === 'A'
                                  ? 'bg-blue-500/25 text-blue-200 border border-blue-400/35'
                                  : 'bg-rose-500/25 text-rose-200 border border-rose-400/35'
                              }`}
                            >
                              Takım {seat.team}
                            </span>
                          )}
                        </div>
                        {occupied ? (
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar
                              name={seat.displayName ?? 'Oyuncu'}
                              color={seat.color ?? '#5B73E8'}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {seat.displayName}
                              </div>
                              <div className="text-[10px] text-[#94A0B5]">
                                {seat.userId === myWaitingLobby.hostId
                                  ? 'Masa sahibi'
                                  : isMe
                                    ? 'Sen'
                                    : seat.isBot
                                      ? 'Bot'
                                      : 'Hazır'}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="py-1.5 text-xs text-emerald-300/90 font-medium">
                            + Buraya otur
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {myWaitingLobby.hostId === currentUser.id ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={myWaitingLobby.playerCount < myWaitingLobby.maxPlayers}
                      onClick={() => onStartLobby(myWaitingLobby.id, false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        Oyunu Başlat ({myWaitingLobby.playerCount}/{myWaitingLobby.maxPlayers})
                      </span>
                    </button>
                    {myWaitingLobby.playerCount < myWaitingLobby.maxPlayers && (
                      <button
                        type="button"
                        onClick={() => onStartLobby(myWaitingLobby.id, true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-semibold transition-colors"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>Eksik koltukları botla doldur ve başlat</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#B0BACB]">
                    Masa sahibinin ({myWaitingLobby.hostName}) oyunu başlatması bekleniyor...
                  </p>
                )}
              </section>
            )}

            {/* Create New Lobby */}
            {!myWaitingLobby && (
              <section className="rounded-2xl bg-[#2D3341] border border-[#444D61] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#A8B8FF]" />
                  <h2 className="text-sm font-semibold text-white">Yeni Masa Oluştur</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLobbyGameType('pisti')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      lobbyGameType === 'pisti'
                        ? 'bg-[#5B73E8]/20 border-[#5B73E8] text-white'
                        : 'bg-[#232732] border-[#444D61] text-[#D1D8E5] hover:border-[#5B667F]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-xs">
                      <Spade className="w-4 h-4 text-emerald-300" />
                      <span>Pişti</span>
                    </div>
                    <p className="text-[10.5px] text-[#94A0B5] mt-1">
                      2 kişi (1v1) veya 4 kişi (2v2 takımlı)
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLobbyGameType('okey101');
                      setLobbyMaxPlayers(4);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      lobbyGameType === 'okey101'
                        ? 'bg-[#5B73E8]/20 border-[#5B73E8] text-white'
                        : 'bg-[#232732] border-[#444D61] text-[#D1D8E5] hover:border-[#5B667F]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-xs">
                      <LayoutGrid className="w-4 h-4 text-amber-300" />
                      <span>101 Okey</span>
                    </div>
                    <p className="text-[10.5px] text-[#94A0B5] mt-1">
                      4 kişi (bireysel veya 2v2 takımlı)
                    </p>
                  </button>

                  <div className="flex flex-col justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#232732] border border-[#444D61]">
                    <span className="text-[10.5px] font-medium text-[#B0BACB]">Kişi / Takım</span>
                    <div className="flex items-center gap-1.5">
                      {lobbyGameType === 'pisti' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setLobbyMaxPlayers(2);
                              setLobbyTeamMode(false);
                            }}
                            className={`flex-1 py-1 rounded-md text-[11px] font-medium ${
                              lobbyMaxPlayers === 2
                                ? 'bg-[#5B73E8] text-white keep-white'
                                : 'bg-[#343B4A] text-[#B0BACB]'
                            }`}
                          >
                            2 Kişi
                          </button>
                          <button
                            type="button"
                            onClick={() => setLobbyMaxPlayers(4)}
                            className={`flex-1 py-1 rounded-md text-[11px] font-medium ${
                              lobbyMaxPlayers === 4
                                ? 'bg-[#5B73E8] text-white keep-white'
                                : 'bg-[#343B4A] text-[#B0BACB]'
                            }`}
                          >
                            4 Kişi
                          </button>
                        </>
                      )}
                      {lobbyGameType === 'okey101' && (
                        <span className="text-xs font-semibold text-white">4 Kişilik Masa</span>
                      )}
                    </div>
                    {(lobbyGameType === 'okey101' || lobbyMaxPlayers === 4) && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D1D8E5] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lobbyTeamMode}
                          onChange={(e) => setLobbyTeamMode(e.target.checked)}
                          className="accent-[#5B73E8]"
                        />
                        <span>2v2 Takımlı (Eşli)</span>
                      </label>
                    )}
                  </div>

                  <div className="flex flex-col justify-between gap-2">
                    <input
                      type="text"
                      maxLength={40}
                      value={lobbyTitle}
                      onChange={(e) => setLobbyTitle(e.target.value)}
                      placeholder="Masa adı (opsiyonel)"
                      className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-xl text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateSubmit}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-semibold transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Masa Kur</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Open Lobbies List */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-300" />
                  <span>Açık Lobiler ({lobbies.length})</span>
                </h2>
              </div>

              {lobbies.length === 0 ? (
                <div className="rounded-2xl bg-[#2D3341] border border-dashed border-[#444D61] p-8 text-center">
                  <p className="text-sm font-medium text-white">Henüz açık masa yok</p>
                  <p className="text-xs text-[#94A0B5] mt-1">
                    Yukarıdan bir Pişti veya 101 Okey masası kurup arkadaşlarını çağırabilirsin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lobbies.map((lobby) => {
                    const isSeated = lobby.seats.some((s) => s.userId === currentUser.id);
                    const full = lobby.playerCount >= lobby.maxPlayers;
                    return (
                      <div
                        key={lobby.id}
                        className="rounded-2xl bg-[#2D3341] border border-[#444D61] p-3.5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-white truncate">
                                {lobby.title}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#343B4A] border border-[#444D61] text-[#D1D8E5]">
                                {GAME_LABELS[lobby.gameType]}
                              </span>
                              {lobby.teamMode && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-400/35 text-blue-200">
                                  2v2
                                </span>
                              )}
                            </div>
                            <p className="text-[10.5px] text-[#94A0B5] mt-0.5">
                              {lobby.status === 'waiting'
                                ? `Bekleniyor · ${lobby.playerCount}/${lobby.maxPlayers} koltuk dolu`
                                : lobby.status === 'playing'
                                  ? 'Oyun sürüyor'
                                  : 'Oyun bitti'}
                            </p>
                          </div>
                          {!isSeated && lobby.status === 'waiting' && !full && (
                            <button
                              type="button"
                              onClick={() => onJoinLobby(lobby.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                            >
                              Otur
                            </button>
                          )}
                          {isSeated && (
                            <button
                              type="button"
                              onClick={() => onJoinLobby(lobby.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-semibold shrink-0"
                            >
                              Masaya dön
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {lobby.seats.map((seat) => (
                            <button
                              key={seat.seatIndex}
                              type="button"
                              disabled={Boolean(seat.userId) || seat.isBot || lobby.status !== 'waiting'}
                              onClick={() => onJoinLobby(lobby.id, seat.seatIndex)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] ${
                                seat.userId || seat.isBot
                                  ? 'bg-[#232732] border-[#3D4557] text-[#E5EAF2]'
                                  : 'bg-[#232732]/50 border-dashed border-[#5B667F] text-emerald-300 hover:border-emerald-400 cursor-pointer'
                              }`}
                            >
                              {seat.team && (
                                <span
                                  className={`font-bold ${
                                    seat.team === 'A' ? 'text-blue-300' : 'text-rose-300'
                                  }`}
                                >
                                  T{seat.team}
                                </span>
                              )}
                              <span>{seat.displayName ?? `Boş ${seat.seatIndex + 1}`}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {section === 'mini' && (
          <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4 items-start">
            <div className="flex justify-center">
              <ChatIdleGames
                isPaused={false}
                activeTab={miniGameTab}
                onTabChange={onChangeMiniGameTab}
                onScoreSubmit={onScoreSubmit}
              />
            </div>

            <aside className="rounded-2xl bg-[#2D3341] border border-[#444D61] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>{GAME_LABELS[miniLeaderboardGame]} · İlk 5</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onChangeSection('leaderboard')}
                  className="text-[10.5px] text-[#A8B8FF] hover:underline"
                >
                  Tümü
                </button>
              </div>
              {miniLeaderboardRows.length === 0 ? (
                <p className="text-[11px] text-[#94A0B5]">
                  Henüz skor kaydedilmedi. İlk puanı sen al!
                </p>
              ) : (
                <div className="space-y-1.5">
                  {miniLeaderboardRows.map((entry, idx) => (
                    <div
                      key={entry.userId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#232732] border border-[#3D4557]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-amber-300 w-4 font-mono-tabular">
                          {idx + 1}.
                        </span>
                        <Avatar name={entry.displayName} color={entry.color} size="xs" />
                        <span className="text-[11.5px] text-white truncate">
                          {entry.displayName}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-emerald-300 font-mono-tabular shrink-0">
                        {entry.bestScore}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </div>
        )}

        {section === 'leaderboard' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {SCOREBOARD_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBoardTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      boardTab === t.id
                        ? 'bg-[#5B73E8] text-white keep-white'
                        : 'bg-[#2D3341] text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onRefreshLeaderboard}
                disabled={loadingLeaderboard}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2D3341] hover:bg-[#3D4557] border border-[#444D61] text-[11px] text-[#E5EAF2]"
              >
                <RefreshCw className={`w-3 h-3 ${loadingLeaderboard ? 'animate-spin' : ''}`} />
                <span>Yenile</span>
              </button>
            </div>

            <div className="rounded-2xl bg-[#2D3341] border border-[#444D61] overflow-hidden">
              {boardTab === 'overall' ? (
                leaderboard && leaderboard.overall.length > 0 ? (
                  <div className="divide-y divide-[#3D4557]">
                    {leaderboard.overall.map((entry, idx) => (
                      <div
                        key={entry.userId}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#343B4A]/60"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-6 text-center text-xs font-bold font-mono-tabular ${
                              idx === 0
                                ? 'text-amber-300'
                                : idx === 1
                                  ? 'text-slate-200'
                                  : idx === 2
                                    ? 'text-orange-300'
                                    : 'text-[#94A0B5]'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <Avatar name={entry.displayName} color={entry.color} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {entry.displayName}
                            </div>
                            <div className="text-[10.5px] text-[#94A0B5] font-mono-tabular">
                              {entry.totalWins} galibiyet · {entry.totalPlayed} oyun
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold text-emerald-300 font-mono-tabular">
                            {entry.totalScore}
                          </div>
                          <div className="text-[10px] text-[#94A0B5]">Toplam puan</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-xs text-[#94A0B5]">
                    Henüz genel skor tablosunda kayıt yok. Bir oyun oynayarak ilk sırayı kap!
                  </div>
                )
              ) : leaderboard && leaderboard.games[boardTab].length > 0 ? (
                <div className="divide-y divide-[#3D4557]">
                  {leaderboard.games[boardTab].map((entry, idx) => (
                    <div
                      key={entry.userId}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#343B4A]/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 text-center text-xs font-bold font-mono-tabular ${
                            idx === 0
                              ? 'text-amber-300'
                              : idx === 1
                                ? 'text-slate-200'
                                : idx === 2
                                  ? 'text-orange-300'
                                  : 'text-[#94A0B5]'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <Avatar name={entry.displayName} color={entry.color} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {entry.displayName}
                          </div>
                          <div className="text-[10.5px] text-[#94A0B5] font-mono-tabular">
                            En iyi: {entry.bestScore} · {entry.wins} galibiyet · {entry.played} oyun
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-emerald-300 font-mono-tabular">
                          {boardTab === 'xox' || boardTab === 'pisti' || boardTab === 'okey101'
                            ? `${entry.wins} G`
                            : entry.bestScore}
                        </div>
                        <div className="text-[10px] text-[#94A0B5]">
                          {`Toplam: ${entry.totalScore}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-[#94A0B5]">
                  {GAME_LABELS[boardTab]} için henüz kayıtlı skor yok.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
