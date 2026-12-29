export type MiniGameId = 'reflex' | 'snake' | 'xox' | 'jump';
export type LobbyGameId = 'pisti' | 'okey101';
export type GameId = MiniGameId | LobbyGameId;

export const GAME_LABELS: Record<GameId, string> = {
  reflex: 'Refleks',
  snake: 'Yılan',
  xox: 'XOX',
  jump: 'Zıpla',
  pisti: 'Pişti',
  okey101: '101 Okey',
};

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  color: string;
  bestScore: number;
  totalScore: number;
  wins: number;
  played: number;
  updatedAt: string;
}

export interface OverallLeaderboardEntry {
  userId: string;
  displayName: string;
  color: string;
  totalScore: number;
  totalWins: number;
  totalPlayed: number;
}

export interface LeaderboardResponse {
  games: Record<GameId, LeaderboardEntry[]>;
  overall: OverallLeaderboardEntry[];
}

export interface LobbySeat {
  seatIndex: number;
  team: 'A' | 'B' | null;
  userId: string | null;
  displayName: string | null;
  color: string | null;
  isBot: boolean;
}

export interface GameLobbySummary {
  id: string;
  gameType: LobbyGameId;
  title: string;
  hostId: string;
  hostName: string;
  maxPlayers: 2 | 4;
  teamMode: boolean;
  status: 'waiting' | 'playing' | 'finished';
  seats: LobbySeat[];
  playerCount: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Pişti Wire Types
// ---------------------------------------------------------------------------

export type CardSuit = 'S' | 'H' | 'D' | 'C';
export type CardRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface PlayingCard {
  id: string;
  suit: CardSuit;
  rank: CardRank;
}

export interface PistiSeatSummary {
  seatIndex: number;
  team: 'A' | 'B' | null;
  userId: string | null;
  displayName: string;
  color: string;
  isBot: boolean;
  cardCount: number;
  capturedCount: number;
  pistiCount: number;
  valePistiCount: number;
  score: number;
  breakdown?: {
    aces: number;
    jacks: number;
    club2: boolean;
    diamond10: boolean;
    pistiPts: number;
    mostCardsBonus: number;
    total: number;
  };
}

export interface PistiClientState {
  lobbyId: string;
  gameType: 'pisti';
  title: string;
  hostId: string;
  maxPlayers: 2 | 4;
  teamMode: boolean;
  status: 'playing' | 'finished';
  mySeatIndex: number;
  turnSeatIndex: number;
  deckCount: number;
  pileCount: number;
  topCard: PlayingCard | null;
  pileHiddenCount: number;
  myHand: PlayingCard[];
  seats: PistiSeatSummary[];
  lastEvent: {
    id: number;
    text: string;
    kind: 'play' | 'capture' | 'pisti' | 'deal' | 'finish';
    seatIndex?: number;
  } | null;
  winnerText: string | null;
  teamScores: { A: number; B: number } | null;
  roundNumber: number;
}

// ---------------------------------------------------------------------------
// 101 Okey Wire Types
// ---------------------------------------------------------------------------

export type TileColor = 'red' | 'black' | 'blue' | 'yellow';

export interface OkeyTile {
  id: string;
  color: TileColor;
  value: number; // 1..13 (for fakeOkey, displays as jester)
  isFakeOkey: boolean;
}

export interface OpenedMeld {
  id: string;
  ownerSeat: number;
  kind: 'run' | 'group' | 'pair';
  tiles: OkeyTile[];
  value: number;
}

export interface OkeySeatSummary {
  seatIndex: number;
  team: 'A' | 'B' | null;
  userId: string | null;
  displayName: string;
  color: string;
  isBot: boolean;
  tileCount: number;
  opened: boolean;
  openType: 'series' | 'pairs' | null;
  openedSum: number;
  lastDiscard: OkeyTile | null;
  penalty: number;
  finished: boolean;
}

export interface OkeyClientState {
  lobbyId: string;
  gameType: 'okey101';
  title: string;
  hostId: string;
  maxPlayers: 4;
  teamMode: boolean;
  status: 'playing' | 'finished';
  mySeatIndex: number;
  turnSeatIndex: number;
  phase: 'draw' | 'discard';
  deckCount: number;
  indicator: OkeyTile;
  okeyRef: { color: TileColor; value: number };
  myRack: OkeyTile[];
  seats: OkeySeatSummary[];
  tableMelds: OpenedMeld[];
  canTakeDiscard: boolean;
  previousDiscard: OkeyTile | null;
  lastEvent: {
    id: number;
    text: string;
    kind: 'draw' | 'open' | 'layoff' | 'discard' | 'finish' | 'info';
  } | null;
  winnerText: string | null;
  finishType: 'normal' | 'okey' | 'elden' | 'deck' | null;
  teamScores: { A: number; B: number } | null;
}

export type ActiveGameClientState = PistiClientState | OkeyClientState;
