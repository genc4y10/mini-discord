import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  CardRank,
  CardSuit,
  GameId,
  GameLobbySummary,
  LeaderboardEntry,
  LeaderboardResponse,
  LobbyGameId,
  LobbySeat,
  OkeyClientState,
  OkeyTile,
  OpenedMeld,
  OverallLeaderboardEntry,
  PistiClientState,
  PlayingCard,
  TileColor,
} from '../src/lib/gameTypes';

const ALL_GAMES: GameId[] = ['reflex', 'snake', 'xox', 'jump', 'pisti', 'okey101'];
const BOT_NAMES = ['Kemal (Bot)', 'Deniz (Bot)', 'Ece (Bot)', 'Mert (Bot)'];
const BOT_COLORS = ['#06B6D4', '#10B981', '#EC4899', '#F59E0B'];

export interface GameUserInfo {
  id: string;
  displayName: string;
  color: string;
}

interface ScoreRecord {
  userId: string;
  displayName: string;
  color: string;
  bestScore: number;
  totalScore: number;
  wins: number;
  played: number;
  updatedAt: string;
}

interface ScoresDb {
  games: Record<GameId, Record<string, ScoreRecord>>;
}

function makeEmptyScoresDb(): ScoresDb {
  return {
    games: {
      reflex: {},
      snake: {},
      xox: {},
      jump: {},
      pisti: {},
      okey101: {},
    },
  };
}

export class GameScoreStore {
  private filePath: string;
  private data: ScoresDb;

  constructor(dataDir: string) {
    this.filePath = path.resolve(dataDir, 'game-scores.json');
    this.data = this.load();
  }

  private load(): ScoresDb {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<ScoresDb>;
        const base = makeEmptyScoresDb();
        if (parsed?.games && typeof parsed.games === 'object') {
          for (const g of ALL_GAMES) {
            const bucket = parsed.games[g];
            if (bucket && typeof bucket === 'object') {
              base.games[g] = bucket;
            }
          }
        }
        return base;
      }
    } catch {
      // Fall back to empty store on parse error
    }
    return makeEmptyScoresDb();
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Non-fatal persistence error
    }
  }

  public recordScore(
    user: GameUserInfo,
    game: GameId,
    rawScore: number,
    won = false
  ): LeaderboardEntry | null {
    if (!ALL_GAMES.includes(game)) return null;
    const score = Math.max(0, Math.min(100_000, Math.round(Number(rawScore) || 0)));
    const bucket = this.data.games[game];
    const existing = bucket[user.id];
    const now = new Date().toISOString();

    const next: ScoreRecord = existing
      ? {
          userId: user.id,
          displayName: user.displayName,
          color: user.color,
          bestScore: Math.max(existing.bestScore, score),
          totalScore: existing.totalScore + score,
          wins: existing.wins + (won ? 1 : 0),
          played: existing.played + 1,
          updatedAt: now,
        }
      : {
          userId: user.id,
          displayName: user.displayName,
          color: user.color,
          bestScore: score,
          totalScore: score,
          wins: won ? 1 : 0,
          played: 1,
          updatedAt: now,
        };

    bucket[user.id] = next;
    this.persist();
    return next;
  }

  public getLeaderboard(getUserById: (id: string) => GameUserInfo | undefined): LeaderboardResponse {
    const games = {} as Record<GameId, LeaderboardEntry[]>;
    const overallMap = new Map<string, OverallLeaderboardEntry>();

    for (const g of ALL_GAMES) {
      const entries = Object.values(this.data.games[g]).map((rec) => {
        const live = getUserById(rec.userId);
        return {
          ...rec,
          displayName: live?.displayName ?? rec.displayName,
          color: live?.color ?? rec.color,
        };
      });

      entries.sort((a, b) => {
        if (g === 'xox' || g === 'pisti' || g === 'okey101') {
          if (b.wins !== a.wins) return b.wins - a.wins;
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        }
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        return b.totalScore - a.totalScore;
      });

      games[g] = entries.slice(0, 25);

      for (const e of entries) {
        const cur = overallMap.get(e.userId);
        if (cur) {
          cur.totalScore += e.totalScore;
          cur.totalWins += e.wins;
          cur.totalPlayed += e.played;
        } else {
          overallMap.set(e.userId, {
            userId: e.userId,
            displayName: e.displayName,
            color: e.color,
            totalScore: e.totalScore,
            totalWins: e.wins,
            totalPlayed: e.played,
          });
        }
      }
    }

    const overall = Array.from(overallMap.values())
      .sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return b.totalWins - a.totalWins;
      })
      .slice(0, 25);

    return { games, overall };
  }
}

// ---------------------------------------------------------------------------
// Utility Helpers
// ---------------------------------------------------------------------------

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pişti Engine
// ---------------------------------------------------------------------------

const CARD_SUITS: CardSuit[] = ['S', 'H', 'D', 'C'];
const CARD_RANKS: CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

interface InternalPistiState {
  status: 'playing' | 'finished';
  deck: PlayingCard[];
  pile: PlayingCard[];
  hands: PlayingCard[][];
  captured: PlayingCard[][];
  pistiCounts: number[];
  valePistiCounts: number[];
  scores: number[];
  breakdowns: Array<{
    aces: number;
    jacks: number;
    club2: boolean;
    diamond10: boolean;
    pistiPts: number;
    mostCardsBonus: number;
    total: number;
  } | null>;
  turnSeatIndex: number;
  lastCapturerSeat: number | null;
  roundNumber: number;
  eventSeq: number;
  lastEvent: PistiClientState['lastEvent'];
  winnerText: string | null;
  teamScores: { A: number; B: number } | null;
}

function makePistiDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of CARD_SUITS) {
    for (const rank of CARD_RANKS) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  return shuffle(deck);
}

function createPistiState(seatCount: number): InternalPistiState {
  const deck = makePistiDeck();
  const pile: PlayingCard[] = [];
  // Draw 4 cards for center (if top card is J, swap it deeper so game opens fairly)
  for (let i = 0; i < 4; i += 1) {
    pile.push(deck.pop()!);
  }
  while (pile[pile.length - 1].rank === 'J' && deck.length > 0) {
    const swapIdx = Math.floor(Math.random() * deck.length);
    const tmp = pile[pile.length - 1];
    pile[pile.length - 1] = deck[swapIdx];
    deck[swapIdx] = tmp;
  }

  const hands: PlayingCard[][] = Array.from({ length: seatCount }, () => []);
  for (let r = 0; r < 4; r += 1) {
    for (let s = 0; s < seatCount; s += 1) {
      const c = deck.pop();
      if (c) hands[s].push(c);
    }
  }

  return {
    status: 'playing',
    deck,
    pile,
    hands,
    captured: Array.from({ length: seatCount }, () => []),
    pistiCounts: Array(seatCount).fill(0),
    valePistiCounts: Array(seatCount).fill(0),
    scores: Array(seatCount).fill(0),
    breakdowns: Array(seatCount).fill(null),
    turnSeatIndex: 0,
    lastCapturerSeat: null,
    roundNumber: 1,
    eventSeq: 1,
    lastEvent: { id: 1, text: 'Kartlar dağıtıldı. İlk hamle bekleniyor.', kind: 'deal' },
    winnerText: null,
    teamScores: null,
  };
}

function calcPistiBreakdown(cards: PlayingCard[], pistiCount: number, valePistiCount: number, mostCardsBonus: number) {
  let aces = 0;
  let jacks = 0;
  let club2 = false;
  let diamond10 = false;
  for (const c of cards) {
    if (c.rank === 'A') aces += 1;
    else if (c.rank === 'J') jacks += 1;
    else if (c.suit === 'C' && c.rank === '2') club2 = true;
    else if (c.suit === 'D' && c.rank === '10') diamond10 = true;
  }
  const pistiPts = pistiCount * 10 + valePistiCount * 20;
  const total = aces + jacks + (club2 ? 2 : 0) + (diamond10 ? 3 : 0) + pistiPts + mostCardsBonus;
  return { aces, jacks, club2, diamond10, pistiPts, mostCardsBonus, total };
}

function rankLabel(rank: CardRank): string {
  return rank === 'A' ? 'As' : rank === 'J' ? 'Vale' : rank === 'Q' ? 'Kız' : rank === 'K' ? 'Papaz' : rank;
}

function pickPistiBotCard(state: InternalPistiState, seatIdx: number): PlayingCard {
  const hand = state.hands[seatIdx];
  const top = state.pile.length > 0 ? state.pile[state.pile.length - 1] : null;
  if (top) {
    // 1. Prefer exact rank match (especially for pişti when pile has 1 card)
    const exactMatch = hand.find((c) => c.rank === top.rank && c.rank !== 'J');
    if (exactMatch) return exactMatch;
    // 2. Capture with J if pile has >= 3 cards or contains valuable card
    const jack = hand.find((c) => c.rank === 'J');
    if (jack) {
      const hasValue = state.pile.some(
        (c) => c.rank === 'A' || c.rank === 'J' || (c.suit === 'C' && c.rank === '2') || (c.suit === 'D' && c.rank === '10')
      );
      if (state.pile.length >= 3 || hasValue || state.pile.length === 1) {
        return jack;
      }
    }
  }
  // 3. Avoid throwing J, A, ♣2, ♦10 onto an empty or small pile if possible
  const safe = hand.find(
    (c) => c.rank !== 'J' && c.rank !== 'A' && !(c.suit === 'C' && c.rank === '2') && !(c.suit === 'D' && c.rank === '10')
  );
  return safe || hand[0];
}

// ---------------------------------------------------------------------------
// 101 Okey Engine
// ---------------------------------------------------------------------------

const TILE_COLORS: TileColor[] = ['red', 'black', 'blue', 'yellow'];

interface InternalOkeyState {
  status: 'playing' | 'finished';
  deck: OkeyTile[];
  indicator: OkeyTile;
  okeyRef: { color: TileColor; value: number };
  racks: OkeyTile[][];
  discards: OkeyTile[][];
  opened: boolean[];
  openTypes: Array<'series' | 'pairs' | null>;
  openedSums: number[];
  tableMelds: OpenedMeld[];
  turnSeatIndex: number;
  phase: 'draw' | 'discard';
  meldSeq: number;
  eventSeq: number;
  lastEvent: OkeyClientState['lastEvent'];
  winnerSeat: number | null;
  winnerText: string | null;
  finishType: OkeyClientState['finishType'];
  penalties: number[];
  teamScores: { A: number; B: number } | null;
  lastDrawnTileId: string | null;
  tookDiscardFromPrevious: boolean;
  previousDiscardTakenTileId: string | null;
}

function isRealOkey(tile: OkeyTile, okeyRef: { color: TileColor; value: number }): boolean {
  return !tile.isFakeOkey && tile.color === okeyRef.color && tile.value === okeyRef.value;
}

function effectiveTile(
  tile: OkeyTile,
  okeyRef: { color: TileColor; value: number }
): { wildcard: true } | { wildcard: false; color: TileColor; value: number } {
  if (isRealOkey(tile, okeyRef)) return { wildcard: true };
  if (tile.isFakeOkey) return { wildcard: false, color: okeyRef.color, value: okeyRef.value };
  return { wildcard: false, color: tile.color, value: tile.value };
}

function tilePenaltyValue(tile: OkeyTile, okeyRef: { color: TileColor; value: number }): number {
  if (isRealOkey(tile, okeyRef)) return 101;
  if (tile.isFakeOkey) return okeyRef.value;
  return tile.value;
}

function makeOkeyDeck(): OkeyTile[] {
  const tiles: OkeyTile[] = [];
  let seq = 1;
  for (let copy = 0; copy < 2; copy += 1) {
    for (const color of TILE_COLORS) {
      for (let value = 1; value <= 13; value += 1) {
        tiles.push({ id: `t-${seq++}`, color, value, isFakeOkey: false });
      }
    }
  }
  // 2 fake okey tiles
  tiles.push({ id: `t-${seq++}`, color: 'red', value: 0, isFakeOkey: true });
  tiles.push({ id: `t-${seq++}`, color: 'black', value: 0, isFakeOkey: true });
  return shuffle(tiles);
}

function createOkeyState(): InternalOkeyState {
  const deck = makeOkeyDeck();
  // Indicator cannot be a fake okey
  let indIdx = deck.findIndex((t) => !t.isFakeOkey);
  if (indIdx < 0) indIdx = 0;
  const indicator = deck.splice(indIdx, 1)[0];
  const okeyRef = {
    color: indicator.color,
    value: indicator.value === 13 ? 1 : indicator.value + 1,
  };

  const racks: OkeyTile[][] = [[], [], [], []];
  for (let s = 0; s < 4; s += 1) {
    const count = s === 0 ? 22 : 21;
    for (let i = 0; i < count; i += 1) {
      racks[s].push(deck.pop()!);
    }
  }

  return {
    status: 'playing',
    deck,
    indicator,
    okeyRef,
    racks,
    discards: [[], [], [], []],
    opened: [false, false, false, false],
    openTypes: [null, null, null, null],
    openedSums: [0, 0, 0, 0],
    tableMelds: [],
    turnSeatIndex: 0,
    phase: 'discard',
    meldSeq: 1,
    eventSeq: 1,
    lastEvent: {
      id: 1,
      text: `Taşlar dağıtıldı. Gösterge: ${colorLabel(indicator.color)} ${indicator.value} → Okey: ${colorLabel(okeyRef.color)} ${okeyRef.value}`,
      kind: 'info',
    },
    winnerSeat: null,
    winnerText: null,
    finishType: null,
    penalties: [0, 0, 0, 0],
    teamScores: null,
    lastDrawnTileId: null,
    tookDiscardFromPrevious: false,
    previousDiscardTakenTileId: null,
  };
}

function colorLabel(color: TileColor): string {
  return color === 'red' ? 'Kırmızı' : color === 'black' ? 'Siyah' : color === 'blue' ? 'Mavi' : 'Sarı';
}

function validateGroupMeld(
  tiles: OkeyTile[],
  okeyRef: { color: TileColor; value: number }
): { valid: boolean; value: number; sorted: OkeyTile[] } {
  if (tiles.length < 3 || tiles.length > 4) return { valid: false, value: 0, sorted: tiles };
  const nonWild: Array<{ tile: OkeyTile; color: TileColor; value: number }> = [];
  const wilds: OkeyTile[] = [];
  for (const t of tiles) {
    const eff = effectiveTile(t, okeyRef);
    if (eff.wildcard) wilds.push(t);
    else nonWild.push({ tile: t, color: eff.color, value: eff.value });
  }
  if (nonWild.length === 0) return { valid: false, value: 0, sorted: tiles };
  const targetVal = nonWild[0].value;
  const seenColors = new Set<TileColor>();
  for (const nw of nonWild) {
    if (nw.value !== targetVal) return { valid: false, value: 0, sorted: tiles };
    if (seenColors.has(nw.color)) return { valid: false, value: 0, sorted: tiles };
    seenColors.add(nw.color);
  }
  const sorted = [...nonWild.sort((a, b) => TILE_COLORS.indexOf(a.color) - TILE_COLORS.indexOf(b.color)).map((n) => n.tile), ...wilds];
  return { valid: true, value: targetVal * tiles.length, sorted };
}

function validateRunMeld(
  tiles: OkeyTile[],
  okeyRef: { color: TileColor; value: number }
): { valid: boolean; value: number; sorted: OkeyTile[] } {
  if (tiles.length < 3 || tiles.length > 13) return { valid: false, value: 0, sorted: tiles };
  const nonWild: Array<{ tile: OkeyTile; color: TileColor; value: number }> = [];
  const wilds: OkeyTile[] = [];
  for (const t of tiles) {
    const eff = effectiveTile(t, okeyRef);
    if (eff.wildcard) wilds.push(t);
    else nonWild.push({ tile: t, color: eff.color, value: eff.value });
  }
  if (nonWild.length === 0) return { valid: false, value: 0, sorted: tiles };
  const targetColor = nonWild[0].color;
  if (nonWild.some((nw) => nw.color !== targetColor)) return { valid: false, value: 0, sorted: tiles };

  const tryFit = (allowWrapAceHigh: boolean): { valid: boolean; value: number; sorted: OkeyTile[] } | null => {
    const mapped = nonWild.map((nw) => ({
      tile: nw.tile,
      pos: allowWrapAceHigh && nw.value === 1 ? 14 : nw.value,
      realVal: nw.value,
    }));
    const uniquePos = new Set(mapped.map((m) => m.pos));
    if (uniquePos.size !== mapped.length) return null;

    const minPos = Math.min(...mapped.map((m) => m.pos));
    const maxPos = Math.max(...mapped.map((m) => m.pos));
    const maxAllowed = allowWrapAceHigh ? 14 : 13;
    const neededSpan = maxPos - minPos + 1;
    if (neededSpan > tiles.length) return null;

    const remainingWilds = tiles.length - neededSpan;
    // Prefer extending upwards to maximize 101 sum, within maxAllowed
    let end = maxPos + remainingWilds;
    let start = minPos;
    if (end > maxAllowed) {
      const overflow = end - maxAllowed;
      end = maxAllowed;
      start -= overflow;
    }
    if (start < 1) return null;
    if (end - start + 1 !== tiles.length) return null;

    const byPos = new Map(mapped.map((m) => [m.pos, m.tile]));
    const wildQueue = [...wilds];
    const sorted: OkeyTile[] = [];
    let sum = 0;
    for (let p = start; p <= end; p += 1) {
      const actual = p === 14 ? 1 : p;
      sum += actual;
      const existing = byPos.get(p);
      if (existing) sorted.push(existing);
      else sorted.push(wildQueue.pop()!);
    }
    return { valid: true, value: sum, sorted };
  };

  // Try normal 1..13 first, then 12-13-1 wrap
  const normal = tryFit(false);
  const wrap = tryFit(true);
  if (normal && wrap) return wrap.value > normal.value ? wrap : normal;
  if (normal) return normal;
  if (wrap) return wrap;
  return { valid: false, value: 0, sorted: tiles };
}

function validatePairMeld(
  tiles: OkeyTile[],
  okeyRef: { color: TileColor; value: number }
): { valid: boolean; value: number; sorted: OkeyTile[] } {
  if (tiles.length !== 2) return { valid: false, value: 0, sorted: tiles };
  const a = effectiveTile(tiles[0], okeyRef);
  const b = effectiveTile(tiles[1], okeyRef);
  if (a.wildcard || b.wildcard) {
    const baseVal = !a.wildcard ? a.value : !b.wildcard ? b.value : okeyRef.value;
    return { valid: true, value: baseVal * 2, sorted: tiles };
  }
  if (a.color === b.color && a.value === b.value) {
    return { valid: true, value: a.value * 2, sorted: tiles };
  }
  return { valid: false, value: 0, sorted: tiles };
}

function classifyMeld(
  tiles: OkeyTile[],
  okeyRef: { color: TileColor; value: number }
): { kind: 'run' | 'group' | 'pair'; value: number; sorted: OkeyTile[] } | null {
  if (tiles.length === 2) {
    const p = validatePairMeld(tiles, okeyRef);
    return p.valid ? { kind: 'pair', value: p.value, sorted: p.sorted } : null;
  }
  const g = validateGroupMeld(tiles, okeyRef);
  if (g.valid) return { kind: 'group', value: g.value, sorted: g.sorted };
  const r = validateRunMeld(tiles, okeyRef);
  if (r.valid) return { kind: 'run', value: r.value, sorted: r.sorted };
  return null;
}

function findAutoMeldsForBot(rack: OkeyTile[], okeyRef: { color: TileColor; value: number }): {
  kind: 'series' | 'pairs';
  melds: Array<{ kind: 'run' | 'group' | 'pair'; tiles: OkeyTile[]; value: number }>;
  total: number;
} | null {
  const used = new Set<string>();
  const melds: Array<{ kind: 'run' | 'group' | 'pair'; tiles: OkeyTile[]; value: number }> = [];
  let total = 0;

  // 1. Greedy high-value groups (4-of-a-kind then 3-of-a-kind)
  for (let v = 13; v >= 1; v -= 1) {
    const candidates = TILE_COLORS.map((c) =>
      rack.find((t) => {
        if (used.has(t.id)) return false;
        const eff = effectiveTile(t, okeyRef);
        return !eff.wildcard && eff.color === c && eff.value === v;
      })
    ).filter((t): t is OkeyTile => Boolean(t));
    if (candidates.length >= 3) {
      const picked = candidates.slice(0, 4);
      const res = validateGroupMeld(picked, okeyRef);
      if (res.valid) {
        picked.forEach((t) => used.add(t.id));
        melds.push({ kind: 'group', tiles: res.sorted, value: res.value });
        total += res.value;
      }
    }
  }

  // 2. Greedy runs per color
  for (const c of TILE_COLORS) {
    const byVal = new Map<number, OkeyTile>();
    for (const t of rack) {
      if (used.has(t.id)) continue;
      const eff = effectiveTile(t, okeyRef);
      if (!eff.wildcard && eff.color === c && !byVal.has(eff.value)) {
        byVal.set(eff.value, t);
      }
    }
    let start = 13;
    while (start >= 1) {
      if (!byVal.has(start)) {
        start -= 1;
        continue;
      }
      const seq: OkeyTile[] = [byVal.get(start)!];
      let p = start - 1;
      while (p >= 1 && byVal.has(p)) {
        seq.unshift(byVal.get(p)!);
        p -= 1;
      }
      if (seq.length >= 3) {
        const res = validateRunMeld(seq, okeyRef);
        if (res.valid) {
          seq.forEach((t) => used.add(t.id));
          melds.push({ kind: 'run', tiles: res.sorted, value: res.value });
          total += res.value;
        }
      }
      start = p - 1;
    }
  }

  if (total >= 101 && melds.length > 0) {
    return { kind: 'series', melds, total };
  }

  // 3. Check 5+ pairs
  const pairUsed = new Set<string>();
  const pairs: Array<{ kind: 'run' | 'group' | 'pair'; tiles: OkeyTile[]; value: number }> = [];
  for (let i = 0; i < rack.length; i += 1) {
    const a = rack[i];
    if (pairUsed.has(a.id)) continue;
    const ea = effectiveTile(a, okeyRef);
    if (ea.wildcard) continue;
    for (let j = i + 1; j < rack.length; j += 1) {
      const b = rack[j];
      if (pairUsed.has(b.id)) continue;
      const eb = effectiveTile(b, okeyRef);
      if (!eb.wildcard && eb.color === ea.color && eb.value === ea.value) {
        pairUsed.add(a.id);
        pairUsed.add(b.id);
        pairs.push({ kind: 'pair', tiles: [a, b], value: ea.value * 2 });
        break;
      }
    }
  }
  if (pairs.length >= 5) {
    return { kind: 'pairs', melds: pairs, total: pairs.reduce((s, p) => s + p.value, 0) };
  }
  return null;
}

function pickOkeyBotDiscard(rack: OkeyTile[], okeyRef: { color: TileColor; value: number }): OkeyTile {
  const nonWild = rack.filter((t) => !isRealOkey(t, okeyRef));
  const pool = nonWild.length > 0 ? nonWild : rack;
  // Score connectivity (fewer neighbors => discard first)
  const scored = pool.map((t) => {
    const eff = effectiveTile(t, okeyRef);
    if (eff.wildcard) return { tile: t, keepScore: 999 };
    let keepScore = 0;
    for (const other of rack) {
      if (other.id === t.id) continue;
      const oe = effectiveTile(other, okeyRef);
      if (oe.wildcard) continue;
      if (oe.color === eff.color && Math.abs(oe.value - eff.value) === 1) keepScore += 3;
      if (oe.color === eff.color && oe.value === eff.value) keepScore += 2;
      if (oe.value === eff.value && oe.color !== eff.color) keepScore += 2;
    }
    return { tile: t, keepScore: keepScore - eff.value * 0.05 };
  });
  scored.sort((a, b) => a.keepScore - b.keepScore);
  return scored[0].tile;
}

// ---------------------------------------------------------------------------
// Lobby Manager & Socket Wiring
// ---------------------------------------------------------------------------

interface InternalLobby {
  id: string;
  gameType: LobbyGameId;
  title: string;
  hostId: string;
  hostName: string;
  maxPlayers: 2 | 4;
  teamMode: boolean;
  status: 'waiting' | 'playing' | 'finished';
  seats: LobbySeat[];
  createdAt: string;
  pisti?: InternalPistiState;
  okey?: InternalOkeyState;
  botTimer?: NodeJS.Timeout | null;
}

export class GameLobbyManager {
  private io: SocketIOServer;
  private scoreStore: GameScoreStore;
  private getUserById: (id: string) => GameUserInfo | undefined;
  private lobbies = new Map<string, InternalLobby>();

  constructor(
    io: SocketIOServer,
    scoreStore: GameScoreStore,
    getUserById: (id: string) => GameUserInfo | undefined
  ) {
    this.io = io;
    this.scoreStore = scoreStore;
    this.getUserById = getUserById;
  }

  public getLobbiesSummary(): GameLobbySummary[] {
    return Array.from(this.lobbies.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((l) => ({
        id: l.id,
        gameType: l.gameType,
        title: l.title,
        hostId: l.hostId,
        hostName: l.hostName,
        maxPlayers: l.maxPlayers,
        teamMode: l.teamMode,
        status: l.status,
        seats: l.seats,
        playerCount: l.seats.filter((s) => Boolean(s.userId) || s.isBot).length,
        createdAt: l.createdAt,
      }));
  }

  private broadcastLobbies(): void {
    this.io.emit('games:lobbies', { lobbies: this.getLobbiesSummary() });
  }

  public broadcastLeaderboard(): void {
    this.io.emit('games:leaderboard-updated', this.scoreStore.getLeaderboard(this.getUserById));
  }

  private clearBotTimer(lobby: InternalLobby): void {
    if (lobby.botTimer) {
      clearTimeout(lobby.botTimer);
      lobby.botTimer = null;
    }
  }

  private teamForSeat(seatIndex: number, teamMode: boolean, maxPlayers: 2 | 4): 'A' | 'B' | null {
    if (!teamMode || maxPlayers !== 4) return null;
    return seatIndex % 2 === 0 ? 'A' : 'B';
  }

  private buildEmptySeats(maxPlayers: 2 | 4, teamMode: boolean): LobbySeat[] {
    return Array.from({ length: maxPlayers }, (_, idx) => ({
      seatIndex: idx,
      team: this.teamForSeat(idx, teamMode, maxPlayers),
      userId: null,
      displayName: null,
      color: null,
      isBot: false,
    }));
  }

  private emitPistiState(lobby: InternalLobby): void {
    const st = lobby.pisti;
    if (!st) return;
    const topCard = st.pile.length > 0 ? st.pile[st.pile.length - 1] : null;
    const baseSeats = lobby.seats.map((seat, idx) => ({
      seatIndex: idx,
      team: seat.team,
      userId: seat.userId,
      displayName: seat.displayName ?? `Oyuncu ${idx + 1}`,
      color: seat.color ?? '#5B73E8',
      isBot: seat.isBot,
      cardCount: st.hands[idx]?.length ?? 0,
      capturedCount: st.captured[idx]?.length ?? 0,
      pistiCount: st.pistiCounts[idx] ?? 0,
      valePistiCount: st.valePistiCounts[idx] ?? 0,
      score: st.scores[idx] ?? 0,
      breakdown: st.breakdowns[idx] ?? undefined,
    }));

    for (let idx = 0; idx < lobby.seats.length; idx += 1) {
      const seat = lobby.seats[idx];
      if (!seat.userId || seat.isBot) continue;
      const payload: PistiClientState = {
        lobbyId: lobby.id,
        gameType: 'pisti',
        title: lobby.title,
        hostId: lobby.hostId,
        maxPlayers: lobby.maxPlayers,
        teamMode: lobby.teamMode,
        status: st.status,
        mySeatIndex: idx,
        turnSeatIndex: st.turnSeatIndex,
        deckCount: st.deck.length,
        pileCount: st.pile.length,
        topCard,
        pileHiddenCount: Math.max(0, st.pile.length - 1),
        myHand: st.hands[idx] ?? [],
        seats: baseSeats,
        lastEvent: st.lastEvent,
        winnerText: st.winnerText,
        teamScores: st.teamScores,
        roundNumber: st.roundNumber,
      };
      this.io.to(`user:${seat.userId}`).emit('games:state', payload);
    }
  }

  private emitOkeyState(lobby: InternalLobby): void {
    const st = lobby.okey;
    if (!st) return;
    const baseSeats = lobby.seats.map((seat, idx) => ({
      seatIndex: idx,
      team: seat.team,
      userId: seat.userId,
      displayName: seat.displayName ?? `Oyuncu ${idx + 1}`,
      color: seat.color ?? '#5B73E8',
      isBot: seat.isBot,
      tileCount: st.racks[idx]?.length ?? 0,
      opened: st.opened[idx] ?? false,
      openType: st.openTypes[idx] ?? null,
      openedSum: st.openedSums[idx] ?? 0,
      lastDiscard:
        st.discards[idx] && st.discards[idx].length > 0
          ? st.discards[idx][st.discards[idx].length - 1]
          : null,
      penalty: st.penalties[idx] ?? 0,
      finished: st.winnerSeat === idx,
    }));

    for (let idx = 0; idx < lobby.seats.length; idx += 1) {
      const seat = lobby.seats[idx];
      if (!seat.userId || seat.isBot) continue;
      const prevSeat = (idx + 3) % 4;
      const prevDiscards = st.discards[prevSeat] ?? [];
      const previousDiscard = prevDiscards.length > 0 ? prevDiscards[prevDiscards.length - 1] : null;
      const payload: OkeyClientState = {
        lobbyId: lobby.id,
        gameType: 'okey101',
        title: lobby.title,
        hostId: lobby.hostId,
        maxPlayers: 4,
        teamMode: lobby.teamMode,
        status: st.status,
        mySeatIndex: idx,
        turnSeatIndex: st.turnSeatIndex,
        phase: st.phase,
        deckCount: st.deck.length,
        indicator: st.indicator,
        okeyRef: st.okeyRef,
        myRack: st.racks[idx] ?? [],
        seats: baseSeats,
        tableMelds: st.tableMelds,
        canTakeDiscard: st.turnSeatIndex === idx && st.phase === 'draw' && Boolean(previousDiscard),
        previousDiscard,
        lastEvent: st.lastEvent,
        winnerText: st.winnerText,
        finishType: st.finishType,
        teamScores: st.teamScores,
      };
      this.io.to(`user:${seat.userId}`).emit('games:state', payload);
    }
  }

  private scheduleBotIfNeeded(lobby: InternalLobby): void {
    this.clearBotTimer(lobby);
    if (lobby.status !== 'playing') return;

    if (lobby.gameType === 'pisti' && lobby.pisti && lobby.pisti.status === 'playing') {
      const seat = lobby.seats[lobby.pisti.turnSeatIndex];
      if (!seat?.isBot) return;
      lobby.botTimer = setTimeout(() => {
        if (!this.lobbies.has(lobby.id) || lobby.status !== 'playing' || !lobby.pisti) return;
        const turnIdx = lobby.pisti.turnSeatIndex;
        if (!lobby.seats[turnIdx]?.isBot || lobby.pisti.hands[turnIdx].length === 0) return;
        const card = pickPistiBotCard(lobby.pisti, turnIdx);
        this.playPistiCard(lobby, turnIdx, card.id);
      }, 650);
    } else if (lobby.gameType === 'okey101' && lobby.okey && lobby.okey.status === 'playing') {
      const seat = lobby.seats[lobby.okey.turnSeatIndex];
      if (!seat?.isBot) return;
      lobby.botTimer = setTimeout(() => {
        if (!this.lobbies.has(lobby.id) || lobby.status !== 'playing' || !lobby.okey) return;
        this.runOkeyBotTurn(lobby, lobby.okey.turnSeatIndex);
      }, 750);
    }
  }

  private playPistiCard(lobby: InternalLobby, seatIndex: number, cardId: string): { ok: boolean; error?: string } {
    const st = lobby.pisti;
    if (!st || st.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (st.turnSeatIndex !== seatIndex) return { ok: false, error: 'Sıra sizde değil.' };

    const hand = st.hands[seatIndex];
    const cardIdx = hand.findIndex((c) => c.id === cardId);
    if (cardIdx < 0) return { ok: false, error: 'Kart elinizde yok.' };

    const card = hand.splice(cardIdx, 1)[0];
    const prevTop = st.pile.length > 0 ? st.pile[st.pile.length - 1] : null;
    const playerName = lobby.seats[seatIndex]?.displayName ?? `Oyuncu ${seatIndex + 1}`;
    st.pile.push(card);

    if (prevTop && (card.rank === prevTop.rank || card.rank === 'J')) {
      const isPisti = st.pile.length === 2 && card.rank === prevTop.rank;
      const isValePisti = isPisti && card.rank === 'J';
      if (isValePisti) {
        st.valePistiCounts[seatIndex] += 1;
        st.eventSeq += 1;
        st.lastEvent = {
          id: st.eventSeq,
          text: `${playerName} VALE PİŞTİ yaptı! (+20)`,
          kind: 'pisti',
          seatIndex,
        };
      } else if (isPisti) {
        st.pistiCounts[seatIndex] += 1;
        st.eventSeq += 1;
        st.lastEvent = {
          id: st.eventSeq,
          text: `${playerName} PİŞTİ yaptı! (+10)`,
          kind: 'pisti',
          seatIndex,
        };
      } else {
        st.eventSeq += 1;
        st.lastEvent = {
          id: st.eventSeq,
          text: `${playerName} yerdeki ${st.pile.length} kartı topladı.`,
          kind: 'capture',
          seatIndex,
        };
      }
      st.captured[seatIndex].push(...st.pile);
      st.pile = [];
      st.lastCapturerSeat = seatIndex;
    } else {
      st.eventSeq += 1;
      st.lastEvent = {
        id: st.eventSeq,
        text: `${playerName} ${rankLabel(card.rank)} attı.`,
        kind: 'play',
        seatIndex,
      };
    }

    // Advance turn
    st.turnSeatIndex = (st.turnSeatIndex + 1) % lobby.maxPlayers;

    // Deal next hand if all hands are empty
    const allEmpty = st.hands.every((h) => h.length === 0);
    if (allEmpty) {
      if (st.deck.length >= lobby.maxPlayers * 4) {
        for (let r = 0; r < 4; r += 1) {
          for (let s = 0; s < lobby.maxPlayers; s += 1) {
            const c = st.deck.pop();
            if (c) st.hands[s].push(c);
          }
        }
        st.roundNumber += 1;
        st.eventSeq += 1;
        st.lastEvent = {
          id: st.eventSeq,
          text: `${st.roundNumber}. el kartları dağıtıldı.`,
          kind: 'deal',
        };
      } else {
        this.finishPistiGame(lobby);
        return { ok: true };
      }
    }

    this.emitPistiState(lobby);
    this.scheduleBotIfNeeded(lobby);
    return { ok: true };
  }

  private finishPistiGame(lobby: InternalLobby): void {
    const st = lobby.pisti;
    if (!st) return;
    if (st.pile.length > 0) {
      const receiver = st.lastCapturerSeat ?? 0;
      st.captured[receiver].push(...st.pile);
      st.pile = [];
    }

    const maxCards = Math.max(...st.captured.map((c) => c.length));
    const maxHolders = st.captured.filter((c) => c.length === maxCards).length;

    for (let i = 0; i < lobby.maxPlayers; i += 1) {
      const bonus = st.captured[i].length === maxCards && maxHolders === 1 ? 3 : 0;
      const bd = calcPistiBreakdown(st.captured[i], st.pistiCounts[i], st.valePistiCounts[i], bonus);
      st.breakdowns[i] = bd;
      st.scores[i] = bd.total;
    }

    let winnerText = '';
    const winningSeats = new Set<number>();

    if (lobby.teamMode && lobby.maxPlayers === 4) {
      const teamA = st.scores[0] + st.scores[2];
      const teamB = st.scores[1] + st.scores[3];
      st.teamScores = { A: teamA, B: teamB };
      if (teamA > teamB) {
        winnerText = `Takım A kazandı! (${teamA} - ${teamB})`;
        winningSeats.add(0);
        winningSeats.add(2);
      } else if (teamB > teamA) {
        winnerText = `Takım B kazandı! (${teamB} - ${teamA})`;
        winningSeats.add(1);
        winningSeats.add(3);
      } else {
        winnerText = `Berabere! (${teamA} - ${teamB})`;
      }
    } else {
      const topScore = Math.max(...st.scores);
      const winners = st.scores
        .map((sc, idx) => ({ sc, idx }))
        .filter((x) => x.sc === topScore);
      winners.forEach((w) => winningSeats.add(w.idx));
      if (winners.length === 1) {
        winnerText = `${lobby.seats[winners[0].idx].displayName} kazandı! (${topScore} puan)`;
      } else {
        winnerText = `Berabere! (${topScore} puan)`;
      }
    }

    st.status = 'finished';
    st.winnerText = winnerText;
    st.eventSeq += 1;
    st.lastEvent = { id: st.eventSeq, text: winnerText, kind: 'finish' };
    lobby.status = 'finished';
    this.clearBotTimer(lobby);

    // Record scores for real players
    let recordedAny = false;
    for (let i = 0; i < lobby.maxPlayers; i += 1) {
      const seat = lobby.seats[i];
      if (!seat.userId || seat.isBot) continue;
      const u = this.getUserById(seat.userId) ?? {
        id: seat.userId,
        displayName: seat.displayName ?? 'Oyuncu',
        color: seat.color ?? '#5B73E8',
      };
      this.scoreStore.recordScore(u, 'pisti', st.scores[i], winningSeats.has(i));
      recordedAny = true;
    }

    this.emitPistiState(lobby);
    this.broadcastLobbies();
    if (recordedAny) this.broadcastLeaderboard();
  }

  private runOkeyBotTurn(lobby: InternalLobby, seatIndex: number): void {
    const st = lobby.okey;
    if (!st || st.status !== 'playing') return;

    if (st.phase === 'draw') {
      if (st.deck.length === 0) {
        this.finishOkeyGame(lobby, null, 'deck');
        return;
      }
      const tile = st.deck.pop()!;
      st.racks[seatIndex].push(tile);
      st.phase = 'discard';
      st.lastDrawnTileId = tile.id;
      st.tookDiscardFromPrevious = false;
    }

    // Try auto-open if not yet opened
    if (!st.opened[seatIndex]) {
      const found = findAutoMeldsForBot(st.racks[seatIndex], st.okeyRef);
      if (found) {
        const removeIds = new Set(found.melds.flatMap((m) => m.tiles.map((t) => t.id)));
        // Leave at least 1 tile to discard
        if (st.racks[seatIndex].length - removeIds.size >= 1) {
          st.racks[seatIndex] = st.racks[seatIndex].filter((t) => !removeIds.has(t.id));
          for (const m of found.melds) {
            st.tableMelds.push({
              id: `m-${st.meldSeq++}`,
              ownerSeat: seatIndex,
              kind: m.kind,
              tiles: m.tiles,
              value: m.value,
            });
          }
          st.opened[seatIndex] = true;
          st.openTypes[seatIndex] = found.kind;
          st.openedSums[seatIndex] = found.total;
          st.eventSeq += 1;
          st.lastEvent = {
            id: st.eventSeq,
            text: `${lobby.seats[seatIndex].displayName} ${found.kind === 'pairs' ? 'çift' : found.total} ile el açtı!`,
            kind: 'open',
          };
        }
      }
    }

    // If opened, try laying off up to 3 compatible tiles onto table melds
    if (st.opened[seatIndex]) {
      let laidOff = 0;
      for (const meld of st.tableMelds) {
        if (meld.kind === 'pair' || laidOff >= 3) continue;
        if (st.racks[seatIndex].length <= 1) break;
        const idx = st.racks[seatIndex].findIndex((t) => {
          if (isRealOkey(t, st.okeyRef)) return false;
          const next = [...meld.tiles, t];
          const res = meld.kind === 'group' ? validateGroupMeld(next, st.okeyRef) : validateRunMeld(next, st.okeyRef);
          return res.valid;
        });
        if (idx >= 0) {
          const tile = st.racks[seatIndex].splice(idx, 1)[0];
          const res =
            meld.kind === 'group'
              ? validateGroupMeld([...meld.tiles, tile], st.okeyRef)
              : validateRunMeld([...meld.tiles, tile], st.okeyRef);
          meld.tiles = res.sorted;
          meld.value = res.value;
          laidOff += 1;
        }
      }
    }

    // Discard
    if (st.racks[seatIndex].length > 0) {
      const discard = pickOkeyBotDiscard(st.racks[seatIndex], st.okeyRef);
      this.discardOkeyTile(lobby, seatIndex, discard.id);
    }
  }

  private drawOkeyTile(lobby: InternalLobby, seatIndex: number, from: 'deck' | 'discard'): { ok: boolean; error?: string } {
    const st = lobby.okey;
    if (!st || st.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (st.turnSeatIndex !== seatIndex || st.phase !== 'draw') {
      return { ok: false, error: 'Taş çekme sırası sizde değil.' };
    }

    if (from === 'deck') {
      if (st.deck.length === 0) {
        this.finishOkeyGame(lobby, null, 'deck');
        return { ok: true };
      }
      const tile = st.deck.pop()!;
      st.racks[seatIndex].push(tile);
      st.lastDrawnTileId = tile.id;
      st.tookDiscardFromPrevious = false;
      st.previousDiscardTakenTileId = null;
      st.phase = 'discard';
      st.eventSeq += 1;
      st.lastEvent = {
        id: st.eventSeq,
        text: `${lobby.seats[seatIndex].displayName} ortadan taş çekti.`,
        kind: 'draw',
      };
    } else {
      const prevSeat = (seatIndex + 3) % 4;
      const prevPile = st.discards[prevSeat];
      if (!prevPile || prevPile.length === 0) {
        return { ok: false, error: 'Alınabilecek yan taş yok.' };
      }
      const tile = prevPile.pop()!;
      st.racks[seatIndex].push(tile);
      st.lastDrawnTileId = tile.id;
      st.tookDiscardFromPrevious = true;
      st.previousDiscardTakenTileId = tile.id;
      st.phase = 'discard';
      st.eventSeq += 1;
      st.lastEvent = {
        id: st.eventSeq,
        text: `${lobby.seats[seatIndex].displayName} yandan taş aldı.`,
        kind: 'draw',
      };
    }

    this.emitOkeyState(lobby);
    return { ok: true };
  }

  private openOkeyMelds(
    lobby: InternalLobby,
    seatIndex: number,
    meldTileIds: string[][],
    openKind: 'series' | 'pairs'
  ): { ok: boolean; error?: string } {
    const st = lobby.okey;
    if (!st || st.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (st.turnSeatIndex !== seatIndex || st.phase !== 'discard') {
      return { ok: false, error: 'Önce taş çekmelisiniz.' };
    }
    if (!Array.isArray(meldTileIds) || meldTileIds.length === 0) {
      return { ok: false, error: 'En az bir per seçmelisiniz.' };
    }

    const rackMap = new Map(st.racks[seatIndex].map((t) => [t.id, t]));
    const usedIds = new Set<string>();
    const validated: Array<{ kind: 'run' | 'group' | 'pair'; tiles: OkeyTile[]; value: number }> = [];
    let totalSum = 0;

    for (const groupIds of meldTileIds) {
      if (!Array.isArray(groupIds) || groupIds.length < 2) {
        return { ok: false, error: 'Geçersiz per yapısı.' };
      }
      const tiles: OkeyTile[] = [];
      for (const id of groupIds) {
        if (usedIds.has(id)) return { ok: false, error: 'Aynı taş birden fazla per içinde kullanılamaz.' };
        const t = rackMap.get(id);
        if (!t) return { ok: false, error: 'Seçilen taş ıstakanızda bulunamadı.' };
        usedIds.add(id);
        tiles.push(t);
      }

      if (openKind === 'pairs') {
        const res = validatePairMeld(tiles, st.okeyRef);
        if (!res.valid) return { ok: false, error: 'Seçilen taşlardan biri geçerli çift değil.' };
        validated.push({ kind: 'pair', tiles: res.sorted, value: res.value });
        totalSum += res.value;
      } else {
        const cls = classifyMeld(tiles, st.okeyRef);
        if (!cls || cls.kind === 'pair') {
          return { ok: false, error: 'Seçilen taşlardan biri geçerli seri/grup per değil.' };
        }
        validated.push({ kind: cls.kind, tiles: cls.sorted, value: cls.value });
        totalSum += cls.value;
      }
    }

    // Must leave at least 1 tile to discard (unless opening everything is impossible; last discard ends)
    if (st.racks[seatIndex].length - usedIds.size < 1) {
      return { ok: false, error: 'Bitmek için elinizde atacağınız 1 taş kalmalı.' };
    }

    if (!st.opened[seatIndex]) {
      if (openKind === 'pairs' && validated.length < 5) {
        return { ok: false, error: `Çift açmak için en az 5 çift gerekir (seçili: ${validated.length}).` };
      }
      if (openKind === 'series' && totalSum < 101) {
        return { ok: false, error: `El açmak için toplam en az 101 olmalı (seçili: ${totalSum}).` };
      }
    } else if (st.openTypes[seatIndex] === 'pairs' && openKind !== 'pairs') {
      return { ok: false, error: 'Çift açtığınız için sadece çift ekleyebilirsiniz.' };
    }

    st.racks[seatIndex] = st.racks[seatIndex].filter((t) => !usedIds.has(t.id));
    for (const m of validated) {
      st.tableMelds.push({
        id: `m-${st.meldSeq++}`,
        ownerSeat: seatIndex,
        kind: m.kind,
        tiles: m.tiles,
        value: m.value,
      });
    }

    const wasAlreadyOpen = st.opened[seatIndex];
    st.opened[seatIndex] = true;
    if (!wasAlreadyOpen) {
      st.openTypes[seatIndex] = openKind;
    }
    st.openedSums[seatIndex] += totalSum;
    st.tookDiscardFromPrevious = false;
    st.previousDiscardTakenTileId = null;

    st.eventSeq += 1;
    st.lastEvent = {
      id: st.eventSeq,
      text: wasAlreadyOpen
        ? `${lobby.seats[seatIndex].displayName} yeni per indirdi (+${totalSum}).`
        : openKind === 'pairs'
          ? `${lobby.seats[seatIndex].displayName} ${validated.length} çift ile el açtı!`
          : `${lobby.seats[seatIndex].displayName} ${totalSum} puan ile el açtı!`,
      kind: 'open',
    };

    this.emitOkeyState(lobby);
    return { ok: true };
  }

  private layoffOkeyTile(
    lobby: InternalLobby,
    seatIndex: number,
    meldId: string,
    tileId: string
  ): { ok: boolean; error?: string } {
    const st = lobby.okey;
    if (!st || st.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (st.turnSeatIndex !== seatIndex || st.phase !== 'discard') {
      return { ok: false, error: 'İşlek taş atmak için sıranız olmalı ve taş çekmiş olmalısınız.' };
    }
    if (!st.opened[seatIndex]) {
      return { ok: false, error: 'İşlek taş atmak için önce el açmalısınız.' };
    }
    if (st.racks[seatIndex].length <= 1) {
      return { ok: false, error: 'Bitmek için elinizde atacağınız 1 taş kalmalı.' };
    }
    const meld = st.tableMelds.find((m) => m.id === meldId);
    if (!meld || meld.kind === 'pair') {
      return { ok: false, error: 'Bu yere işlek taş eklenemez.' };
    }
    const tileIdx = st.racks[seatIndex].findIndex((t) => t.id === tileId);
    if (tileIdx < 0) return { ok: false, error: 'Taş ıstakanızda yok.' };

    const tile = st.racks[seatIndex][tileIdx];
    const nextTiles = [...meld.tiles, tile];
    const res =
      meld.kind === 'group'
        ? validateGroupMeld(nextTiles, st.okeyRef)
        : validateRunMeld(nextTiles, st.okeyRef);
    if (!res.valid) {
      return { ok: false, error: 'Bu taş seçilen pere uymuyor.' };
    }

    st.racks[seatIndex].splice(tileIdx, 1);
    meld.tiles = res.sorted;
    meld.value = res.value;
    st.eventSeq += 1;
    st.lastEvent = {
      id: st.eventSeq,
      text: `${lobby.seats[seatIndex].displayName} işlek taş ekledi.`,
      kind: 'layoff',
    };
    this.emitOkeyState(lobby);
    return { ok: true };
  }

  private discardOkeyTile(lobby: InternalLobby, seatIndex: number, tileId: string): { ok: boolean; error?: string } {
    const st = lobby.okey;
    if (!st || st.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (st.turnSeatIndex !== seatIndex || st.phase !== 'discard') {
      return { ok: false, error: 'Şu an taş atamazsınız.' };
    }

    const idx = st.racks[seatIndex].findIndex((t) => t.id === tileId);
    if (idx < 0) return { ok: false, error: 'Taş ıstakanızda bulunamadı.' };

    const tile = st.racks[seatIndex].splice(idx, 1)[0];
    st.discards[seatIndex].push(tile);
    st.tookDiscardFromPrevious = false;
    st.previousDiscardTakenTileId = null;

    if (st.racks[seatIndex].length === 0) {
      const finishType: OkeyClientState['finishType'] = isRealOkey(tile, st.okeyRef) ? 'okey' : 'normal';
      this.finishOkeyGame(lobby, seatIndex, finishType);
      return { ok: true };
    }

    st.turnSeatIndex = (st.turnSeatIndex + 1) % 4;
    st.phase = 'draw';
    st.eventSeq += 1;
    st.lastEvent = {
      id: st.eventSeq,
      text: `${lobby.seats[seatIndex].displayName} taş attı.`,
      kind: 'discard',
    };

    this.emitOkeyState(lobby);
    this.scheduleBotIfNeeded(lobby);
    return { ok: true };
  }

  private finishOkeyGame(
    lobby: InternalLobby,
    winnerSeat: number | null,
    finishType: 'normal' | 'okey' | 'elden' | 'deck'
  ): void {
    const st = lobby.okey;
    if (!st) return;

    const multiplier = finishType === 'okey' || finishType === 'elden' ? 2 : 1;
    for (let i = 0; i < 4; i += 1) {
      if (winnerSeat === i) {
        st.penalties[i] = finishType === 'okey' ? -202 : -101;
      } else if (!st.opened[i]) {
        st.penalties[i] = 202 * multiplier;
      } else {
        const sum = st.racks[i].reduce((acc, t) => acc + tilePenaltyValue(t, st.okeyRef), 0);
        st.penalties[i] = sum * multiplier;
      }
    }

    st.winnerSeat = winnerSeat;
    st.finishType = finishType;
    st.status = 'finished';
    lobby.status = 'finished';
    this.clearBotTimer(lobby);

    const winningSeats = new Set<number>();
    let winnerText = '';

    if (lobby.teamMode) {
      const teamA = st.penalties[0] + st.penalties[2];
      const teamB = st.penalties[1] + st.penalties[3];
      st.teamScores = { A: teamA, B: teamB };
      if (teamA < teamB) {
        winnerText = `Takım A kazandı! (${teamA} / ${teamB} ceza)`;
        winningSeats.add(0);
        winningSeats.add(2);
      } else if (teamB < teamA) {
        winnerText = `Takım B kazandı! (${teamB} / ${teamA} ceza)`;
        winningSeats.add(1);
        winningSeats.add(3);
      } else {
        winnerText = `Berabere! (${teamA} / ${teamB} ceza)`;
      }
    } else if (winnerSeat !== null) {
      winningSeats.add(winnerSeat);
      const name = lobby.seats[winnerSeat].displayName ?? `Oyuncu ${winnerSeat + 1}`;
      winnerText =
        finishType === 'okey'
          ? `${name} OKEY İLE BİTTİ!`
          : `${name} eli bitirdi ve kazandı!`;
    } else {
      const minPenalty = Math.min(...st.penalties);
      st.penalties.forEach((p, idx) => {
        if (p === minPenalty) winningSeats.add(idx);
      });
      winnerText = `Deste bitti! En düşük ceza: ${minPenalty}`;
    }

    st.winnerText = winnerText;
    st.eventSeq += 1;
    st.lastEvent = { id: st.eventSeq, text: winnerText, kind: 'finish' };

    let recordedAny = false;
    for (let i = 0; i < 4; i += 1) {
      const seat = lobby.seats[i];
      if (!seat.userId || seat.isBot) continue;
      const u = this.getUserById(seat.userId) ?? {
        id: seat.userId,
        displayName: seat.displayName ?? 'Oyuncu',
        color: seat.color ?? '#5B73E8',
      };
      // Convert penalty into positive leaderboard points (higher is better)
      const pts = winningSeats.has(i) ? Math.max(100, 220 - Math.max(0, st.penalties[i])) : Math.max(10, 120 - Math.min(110, Math.round(Math.max(0, st.penalties[i]) / 4)));
      this.scoreStore.recordScore(u, 'okey101', pts, winningSeats.has(i));
      recordedAny = true;
    }

    this.emitOkeyState(lobby);
    this.broadcastLobbies();
    if (recordedAny) this.broadcastLeaderboard();
  }

  private removeUserFromLobby(lobby: InternalLobby, userId: string): void {
    const idx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
    if (idx < 0) return;

    if (lobby.status === 'waiting') {
      lobby.seats[idx] = {
        seatIndex: idx,
        team: this.teamForSeat(idx, lobby.teamMode, lobby.maxPlayers),
        userId: null,
        displayName: null,
        color: null,
        isBot: false,
      };
    } else {
      // Mid-game disconnect/leave: convert seat to bot so game continues smoothly
      lobby.seats[idx] = {
        ...lobby.seats[idx],
        userId: null,
        displayName: BOT_NAMES[idx % BOT_NAMES.length],
        color: BOT_COLORS[idx % BOT_COLORS.length],
        isBot: true,
      };
    }

    const realRemaining = lobby.seats.filter((s) => s.userId && !s.isBot);
    if (realRemaining.length === 0) {
      this.clearBotTimer(lobby);
      this.lobbies.delete(lobby.id);
      this.broadcastLobbies();
      return;
    }

    if (lobby.hostId === userId) {
      lobby.hostId = realRemaining[0].userId!;
      lobby.hostName = realRemaining[0].displayName ?? 'Oyuncu';
    }

    if (lobby.status === 'playing') {
      if (lobby.gameType === 'pisti') this.emitPistiState(lobby);
      else this.emitOkeyState(lobby);
      this.scheduleBotIfNeeded(lobby);
    }
    this.broadcastLobbies();
  }

  public handleDisconnect(userId: string): void {
    for (const lobby of Array.from(this.lobbies.values())) {
      if (lobby.status === 'waiting' && lobby.seats.some((s) => s.userId === userId && !s.isBot)) {
        this.removeUserFromLobby(lobby, userId);
      }
    }
  }

  public registerSocket(socket: Socket, userId: string): void {
    socket.emit('games:lobbies', { lobbies: this.getLobbiesSummary() });

    // Sync active game state on reconnect if user is seated in a playing/finished lobby
    for (const lobby of this.lobbies.values()) {
      if (lobby.seats.some((s) => s.userId === userId && !s.isBot) && lobby.status !== 'waiting') {
        if (lobby.gameType === 'pisti') this.emitPistiState(lobby);
        else this.emitOkeyState(lobby);
      }
    }

    const respond = (ack: unknown, payload: Record<string, unknown>) => {
      if (typeof ack === 'function') ack(payload);
    };

    socket.on('games:lobbies:sync', () => {
      socket.emit('games:lobbies', { lobbies: this.getLobbiesSummary() });
    });

    socket.on('games:lobby:create', (raw: unknown, ack?: unknown) => {
      const user = this.getUserById(userId);
      if (!user) return respond(ack, { ok: false, error: 'Oturum bulunamadı.' });
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const gameType: LobbyGameId = data.gameType === 'okey101' ? 'okey101' : 'pisti';
      const maxPlayers: 2 | 4 = gameType === 'okey101' ? 4 : data.maxPlayers === 2 ? 2 : 4;
      const teamMode = maxPlayers === 4 ? Boolean(data.teamMode) : false;
      const rawTitle = typeof data.title === 'string' ? data.title.trim() : '';
      const defaultTitle =
        gameType === 'okey101'
          ? `${user.displayName} · 101 Okey`
          : `${user.displayName} · Pişti`;
      const title = (rawTitle || defaultTitle).slice(0, 42);

      // Leave any existing waiting lobby first
      for (const existing of Array.from(this.lobbies.values())) {
        if (existing.status === 'waiting' && existing.seats.some((s) => s.userId === userId)) {
          this.removeUserFromLobby(existing, userId);
        }
      }

      const id = `lobby-${crypto.randomBytes(4).toString('hex')}`;
      const seats = this.buildEmptySeats(maxPlayers, teamMode);
      seats[0] = {
        seatIndex: 0,
        team: this.teamForSeat(0, teamMode, maxPlayers),
        userId: user.id,
        displayName: user.displayName,
        color: user.color,
        isBot: false,
      };

      const lobby: InternalLobby = {
        id,
        gameType,
        title,
        hostId: user.id,
        hostName: user.displayName,
        maxPlayers,
        teamMode,
        status: 'waiting',
        seats,
        createdAt: new Date().toISOString(),
      };
      this.lobbies.set(id, lobby);
      this.broadcastLobbies();
      respond(ack, { ok: true, lobbyId: id });
    });

    socket.on('games:lobby:join', (raw: unknown, ack?: unknown) => {
      const user = this.getUserById(userId);
      if (!user) return respond(ack, { ok: false, error: 'Oturum bulunamadı.' });
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobbyId = typeof data.lobbyId === 'string' ? data.lobbyId : '';
      const lobby = this.lobbies.get(lobbyId);
      if (!lobby) return respond(ack, { ok: false, error: 'Lobi bulunamadı.' });

      const existingSeat = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (existingSeat >= 0) {
        if (lobby.status !== 'waiting') {
          if (lobby.gameType === 'pisti') this.emitPistiState(lobby);
          else this.emitOkeyState(lobby);
        }
        return respond(ack, { ok: true, lobbyId: lobby.id });
      }
      if (lobby.status !== 'waiting') {
        return respond(ack, { ok: false, error: 'Bu oyun zaten başladı.' });
      }

      const desiredSeat =
        typeof data.seatIndex === 'number' && data.seatIndex >= 0 && data.seatIndex < lobby.maxPlayers
          ? Math.floor(data.seatIndex)
          : -1;
      const targetSeat =
        desiredSeat >= 0 && !lobby.seats[desiredSeat].userId && !lobby.seats[desiredSeat].isBot
          ? desiredSeat
          : lobby.seats.findIndex((s) => !s.userId && !s.isBot);

      if (targetSeat < 0) return respond(ack, { ok: false, error: 'Lobi dolu.' });

      // Remove from other waiting lobbies
      for (const other of Array.from(this.lobbies.values())) {
        if (other.id !== lobby.id && other.status === 'waiting' && other.seats.some((s) => s.userId === userId)) {
          this.removeUserFromLobby(other, userId);
        }
      }

      lobby.seats[targetSeat] = {
        seatIndex: targetSeat,
        team: this.teamForSeat(targetSeat, lobby.teamMode, lobby.maxPlayers),
        userId: user.id,
        displayName: user.displayName,
        color: user.color,
        isBot: false,
      };
      this.broadcastLobbies();
      respond(ack, { ok: true, lobbyId: lobby.id });
    });

    socket.on('games:lobby:switch-seat', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.status !== 'waiting') return respond(ack, { ok: false, error: 'Koltuk değiştirilemez.' });
      const curIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      const nextIdx = typeof data.seatIndex === 'number' ? Math.floor(data.seatIndex) : -1;
      if (curIdx < 0 || nextIdx < 0 || nextIdx >= lobby.maxPlayers) {
        return respond(ack, { ok: false, error: 'Geçersiz koltuk.' });
      }
      if (lobby.seats[nextIdx].userId || lobby.seats[nextIdx].isBot) {
        return respond(ack, { ok: false, error: 'Bu koltuk dolu.' });
      }
      const userSeat = lobby.seats[curIdx];
      lobby.seats[curIdx] = {
        seatIndex: curIdx,
        team: this.teamForSeat(curIdx, lobby.teamMode, lobby.maxPlayers),
        userId: null,
        displayName: null,
        color: null,
        isBot: false,
      };
      lobby.seats[nextIdx] = {
        ...userSeat,
        seatIndex: nextIdx,
        team: this.teamForSeat(nextIdx, lobby.teamMode, lobby.maxPlayers),
      };
      this.broadcastLobbies();
      respond(ack, { ok: true });
    });

    socket.on('games:lobby:leave', (raw: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby) return;
      this.removeUserFromLobby(lobby, userId);
    });

    socket.on('games:lobby:start', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby) return respond(ack, { ok: false, error: 'Lobi bulunamadı.' });
      if (lobby.hostId !== userId) return respond(ack, { ok: false, error: 'Sadece masa sahibi başlatabilir.' });
      if (lobby.status !== 'waiting') return respond(ack, { ok: false, error: 'Oyun zaten başladı.' });

      const fillWithBots = Boolean(data.fillWithBots);
      const emptyCount = lobby.seats.filter((s) => !s.userId && !s.isBot).length;
      if (emptyCount > 0 && !fillWithBots) {
        return respond(ack, {
          ok: false,
          error: `Masa henüz dolmadı (${lobby.maxPlayers - emptyCount}/${lobby.maxPlayers}). Eksik koltukları botla tamamlayabilirsiniz.`,
        });
      }

      if (fillWithBots) {
        for (let i = 0; i < lobby.maxPlayers; i += 1) {
          if (!lobby.seats[i].userId && !lobby.seats[i].isBot) {
            lobby.seats[i] = {
              seatIndex: i,
              team: this.teamForSeat(i, lobby.teamMode, lobby.maxPlayers),
              userId: null,
              displayName: BOT_NAMES[i % BOT_NAMES.length],
              color: BOT_COLORS[i % BOT_COLORS.length],
              isBot: true,
            };
          }
        }
      }

      lobby.status = 'playing';
      if (lobby.gameType === 'pisti') {
        lobby.pisti = createPistiState(lobby.maxPlayers);
        this.emitPistiState(lobby);
      } else {
        lobby.okey = createOkeyState();
        this.emitOkeyState(lobby);
      }
      this.broadcastLobbies();
      this.scheduleBotIfNeeded(lobby);
      respond(ack, { ok: true });
    });

    socket.on('games:lobby:rematch', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby) return respond(ack, { ok: false, error: 'Lobi bulunamadı.' });
      if (!lobby.seats.some((s) => s.userId === userId && !s.isBot)) {
        return respond(ack, { ok: false, error: 'Bu masada değilsiniz.' });
      }
      lobby.status = 'playing';
      if (lobby.gameType === 'pisti') {
        lobby.pisti = createPistiState(lobby.maxPlayers);
        this.emitPistiState(lobby);
      } else {
        lobby.okey = createOkeyState();
        this.emitOkeyState(lobby);
      }
      this.broadcastLobbies();
      this.scheduleBotIfNeeded(lobby);
      respond(ack, { ok: true });
    });

    // Pişti actions
    socket.on('games:pisti:play', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.gameType !== 'pisti') return respond(ack, { ok: false, error: 'Oyun bulunamadı.' });
      const seatIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (seatIdx < 0) return respond(ack, { ok: false, error: 'Masada değilsiniz.' });
      const res = this.playPistiCard(lobby, seatIdx, typeof data.cardId === 'string' ? data.cardId : '');
      respond(ack, res);
    });

    // 101 Okey actions
    socket.on('games:okey:draw', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.gameType !== 'okey101') return respond(ack, { ok: false, error: 'Oyun bulunamadı.' });
      const seatIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (seatIdx < 0) return respond(ack, { ok: false, error: 'Masada değilsiniz.' });
      const from = data.from === 'discard' ? 'discard' : 'deck';
      respond(ack, this.drawOkeyTile(lobby, seatIdx, from));
    });

    socket.on('games:okey:open', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.gameType !== 'okey101') return respond(ack, { ok: false, error: 'Oyun bulunamadı.' });
      const seatIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (seatIdx < 0) return respond(ack, { ok: false, error: 'Masada değilsiniz.' });
      const openKind = data.openKind === 'pairs' ? 'pairs' : 'series';
      const melds = Array.isArray(data.melds) ? (data.melds as string[][]) : [];
      respond(ack, this.openOkeyMelds(lobby, seatIdx, melds, openKind));
    });

    socket.on('games:okey:layoff', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.gameType !== 'okey101') return respond(ack, { ok: false, error: 'Oyun bulunamadı.' });
      const seatIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (seatIdx < 0) return respond(ack, { ok: false, error: 'Masada değilsiniz.' });
      respond(
        ack,
        this.layoffOkeyTile(
          lobby,
          seatIdx,
          typeof data.meldId === 'string' ? data.meldId : '',
          typeof data.tileId === 'string' ? data.tileId : ''
        )
      );
    });

    socket.on('games:okey:discard', (raw: unknown, ack?: unknown) => {
      const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const lobby = this.lobbies.get(typeof data.lobbyId === 'string' ? data.lobbyId : '');
      if (!lobby || lobby.gameType !== 'okey101') return respond(ack, { ok: false, error: 'Oyun bulunamadı.' });
      const seatIdx = lobby.seats.findIndex((s) => s.userId === userId && !s.isBot);
      if (seatIdx < 0) return respond(ack, { ok: false, error: 'Masada değilsiniz.' });
      respond(ack, this.discardOkeyTile(lobby, seatIdx, typeof data.tileId === 'string' ? data.tileId : ''));
    });
  }
}
