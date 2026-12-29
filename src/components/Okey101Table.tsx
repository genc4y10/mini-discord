import { useEffect, useMemo, useState } from 'react';
import {
  LogOut,
  RotateCcw,
  Trophy,
  Plus,
  Trash2,
  ArrowDownToLine,
  Sparkles,
  Check,
  Layers,
  Send,
  ArrowUpDown,
} from 'lucide-react';
import { Avatar } from './Avatar';
import type { OkeyClientState, OkeyTile, OpenedMeld, TileColor } from '../lib/gameTypes';

const COLOR_ORDER: TileColor[] = ['red', 'blue', 'black', 'yellow'];

function tileTextColor(color: TileColor): string {
  switch (color) {
    case 'red':
      return 'text-rose-600';
    case 'blue':
      return 'text-sky-600';
    case 'black':
      return 'text-slate-900';
    case 'yellow':
      return 'text-amber-600';
  }
}

function tileColorName(color: TileColor): string {
  return color === 'red' ? 'Kırmızı' : color === 'blue' ? 'Mavi' : color === 'black' ? 'Siyah' : 'Sarı';
}

function isRealOkeyTile(tile: OkeyTile, okeyRef: { color: TileColor; value: number }): boolean {
  return !tile.isFakeOkey && tile.color === okeyRef.color && tile.value === okeyRef.value;
}

function OkeyTileChip({
  tile,
  okeyRef,
  selected = false,
  inGroup = false,
  small = false,
  onClick,
}: {
  tile: OkeyTile;
  okeyRef: { color: TileColor; value: number };
  selected?: boolean;
  inGroup?: boolean;
  small?: boolean;
  onClick?: () => void;
}) {
  const realOkey = isRealOkeyTile(tile, okeyRef);
  const displayColor = tile.isFakeOkey ? okeyRef.color : tile.color;
  const dims = small ? 'w-7 h-9 text-xs rounded-md' : 'w-9 h-12 sm:w-10 sm:h-14 text-sm sm:text-base rounded-lg';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={
        tile.isFakeOkey
          ? `Sahte Okey (${tileColorName(okeyRef.color)} ${okeyRef.value} yerine geçer)`
          : realOkey
            ? 'Okey (Joker)'
            : `${tileColorName(tile.color)} ${tile.value}`
      }
      className={`relative ${dims} bg-[#FBF6EB] border flex flex-col items-center justify-center font-extrabold shadow-sm select-none shrink-0 transition-all ${
        selected
          ? 'border-[#5B73E8] ring-2 ring-[#5B73E8] -translate-y-1.5 shadow-md'
          : inGroup
            ? 'border-emerald-500 ring-1 ring-emerald-400 bg-emerald-50'
            : 'border-[#CBBFA6]'
      } ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}`}
    >
      {realOkey ? (
        <>
          <span className="text-[11px] font-black text-amber-600 leading-none">★</span>
          <span className="text-[8px] font-bold text-amber-700 leading-none mt-0.5">OKEY</span>
        </>
      ) : tile.isFakeOkey ? (
        <>
          <span className={`font-black leading-none ${tileTextColor(displayColor)}`}>♣</span>
          <span className="text-[7px] font-bold text-slate-600 leading-none mt-0.5">
            {okeyRef.value}
          </span>
        </>
      ) : (
        <>
          <span className={`leading-none font-mono-tabular ${tileTextColor(tile.color)}`}>
            {tile.value}
          </span>
          <span
            className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
              tile.color === 'red'
                ? 'bg-rose-500'
                : tile.color === 'blue'
                  ? 'bg-sky-500'
                  : tile.color === 'black'
                    ? 'bg-slate-800'
                    : 'bg-amber-500'
            }`}
          />
        </>
      )}
    </button>
  );
}

function estimateMeldValue(tiles: OkeyTile[], okeyRef: { color: TileColor; value: number }): number {
  if (tiles.length < 2) return 0;
  const nonWild = tiles.filter((t) => !isRealOkeyTile(t, okeyRef)).map((t) => ({
    color: t.isFakeOkey ? okeyRef.color : t.color,
    value: t.isFakeOkey ? okeyRef.value : t.value,
  }));
  if (nonWild.length === 0) return 0;
  const sameVal = nonWild.every((n) => n.value === nonWild[0].value);
  if (sameVal) return nonWild[0].value * tiles.length;
  const sameColor = nonWild.every((n) => n.color === nonWild[0].color);
  if (sameColor && tiles.length >= 3) {
    const vals = [...new Set(nonWild.map((n) => n.value))].sort((a, b) => a - b);
    const min = vals[0];
    const max = vals[vals.length - 1];
    const missing = max - min + 1 - vals.length;
    const wildCount = tiles.length - nonWild.length;
    if (missing <= wildCount) {
      const extra = wildCount - missing;
      let start = min;
      let end = max + extra;
      if (end > 13) {
        const diff = end - 13;
        end = 13;
        start = Math.max(1, start - diff);
      }
      let sum = 0;
      for (let v = start; v <= end; v += 1) sum += v;
      return sum;
    }
  }
  return nonWild.reduce((s, n) => s + n.value, 0);
}

export function Okey101Table({
  state,
  onDraw,
  onOpenMelds,
  onLayoff,
  onDiscard,
  onRematch,
  onLeave,
  errorText,
}: {
  state: OkeyClientState;
  onDraw: (from: 'deck' | 'discard') => void;
  onOpenMelds: (melds: string[][], openKind: 'series' | 'pairs') => void;
  onLayoff: (meldId: string, tileId: string) => void;
  onDiscard: (tileId: string) => void;
  onRematch: () => void;
  onLeave: () => void;
  errorText?: string;
}) {
  const [sortMode, setSortMode] = useState<'none' | 'series' | 'pairs'>('series');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [stagedMelds, setStagedMelds] = useState<string[][]>([]);

  const mySeat = state.seats[state.mySeatIndex];
  const isMyTurn = state.status === 'playing' && state.turnSeatIndex === state.mySeatIndex;
  const needDraw = isMyTurn && state.phase === 'draw';
  const needDiscard = isMyTurn && state.phase === 'discard';

  // Clean up stale selections if rack changes
  useEffect(() => {
    const rackIds = new Set(state.myRack.map((t) => t.id));
    setSelectedIds((prev) => prev.filter((id) => rackIds.has(id)));
    setStagedMelds((prev) =>
      prev.map((g) => g.filter((id) => rackIds.has(id))).filter((g) => g.length >= 2)
    );
  }, [state.myRack]);

  const sortedRack = useMemo(() => {
    const arr = [...state.myRack];
    if (sortMode === 'series') {
      arr.sort((a, b) => {
        const ao = isRealOkeyTile(a, state.okeyRef) ? 1 : 0;
        const bo = isRealOkeyTile(b, state.okeyRef) ? 1 : 0;
        if (ao !== bo) return ao - bo;
        const ac = a.isFakeOkey ? state.okeyRef.color : a.color;
        const bc = b.isFakeOkey ? state.okeyRef.color : b.color;
        const ci = COLOR_ORDER.indexOf(ac) - COLOR_ORDER.indexOf(bc);
        if (ci !== 0) return ci;
        const av = a.isFakeOkey ? state.okeyRef.value : a.value;
        const bv = b.isFakeOkey ? state.okeyRef.value : b.value;
        return av - bv;
      });
    } else if (sortMode === 'pairs') {
      arr.sort((a, b) => {
        const av = isRealOkeyTile(a, state.okeyRef) ? 99 : a.isFakeOkey ? state.okeyRef.value : a.value;
        const bv = isRealOkeyTile(b, state.okeyRef) ? 99 : b.isFakeOkey ? state.okeyRef.value : b.value;
        if (av !== bv) return av - bv;
        const ac = a.isFakeOkey ? state.okeyRef.color : a.color;
        const bc = b.isFakeOkey ? state.okeyRef.color : b.color;
        return COLOR_ORDER.indexOf(ac) - COLOR_ORDER.indexOf(bc);
      });
    }
    return arr;
  }, [state.myRack, state.okeyRef, sortMode]);

  const rackMap = useMemo(() => new Map(state.myRack.map((t) => [t.id, t])), [state.myRack]);
  const stagedIdSet = useMemo(() => new Set(stagedMelds.flat()), [stagedMelds]);
  const stagedTotal = useMemo(
    () =>
      stagedMelds.reduce((sum, ids) => {
        const tiles = ids.map((id) => rackMap.get(id)).filter((t): t is OkeyTile => Boolean(t));
        return sum + estimateMeldValue(tiles, state.okeyRef);
      }, 0),
    [stagedMelds, rackMap, state.okeyRef]
  );

  const toggleSelect = (tileId: string) => {
    if (stagedIdSet.has(tileId)) return;
    setSelectedIds((prev) =>
      prev.includes(tileId) ? prev.filter((id) => id !== tileId) : [...prev, tileId]
    );
  };

  const addSelectedAsMeld = () => {
    if (selectedIds.length < 2) return;
    setStagedMelds((prev) => [...prev, selectedIds]);
    setSelectedIds([]);
  };

  const handleOpenSeries = () => {
    const groups = selectedIds.length >= 3 && stagedMelds.length === 0 ? [selectedIds] : stagedMelds;
    if (groups.length === 0) return;
    onOpenMelds(groups, 'series');
    setStagedMelds([]);
    setSelectedIds([]);
  };

  const handleOpenPairs = () => {
    const groups = selectedIds.length === 2 && stagedMelds.length === 0 ? [selectedIds] : stagedMelds;
    if (groups.length === 0) return;
    onOpenMelds(groups, 'pairs');
    setStagedMelds([]);
    setSelectedIds([]);
  };

  const handleDiscardSelected = () => {
    if (selectedIds.length !== 1) return;
    onDiscard(selectedIds[0]);
    setSelectedIds([]);
  };

  const opponents = [1, 2, 3].map((off) => state.seats[(state.mySeatIndex + off) % 4]);

  return (
    <div className="h-full flex flex-col gap-2.5 p-2.5 sm:p-4 overflow-y-auto chat-scroll">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#2D3341] border border-[#444D61] rounded-xl px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-white truncate">{state.title}</span>
          <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/35 text-amber-200 whitespace-nowrap">
            {state.teamMode ? '2v2 Takımlı 101' : '4 Kişilik 101'}
          </span>
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#232732] border border-[#3D4557] text-[10.5px] text-[#E5EAF2]">
            <span>Gösterge:</span>
            <OkeyTileChip tile={state.indicator} okeyRef={state.okeyRef} small />
            <span className="text-amber-300 font-semibold">
              Okey: {tileColorName(state.okeyRef.color)} {state.okeyRef.value}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E5EAF2] bg-[#343B4A] hover:bg-red-500/25 hover:text-red-100 border border-[#444D61] rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Çık</span>
        </button>
      </div>

      {/* Felt Table */}
      <div className="relative flex-1 min-h-[290px] rounded-3xl bg-gradient-to-br from-[#134D3C] via-[#195E4A] to-[#0F3A2E] border-4 border-[#6B462B] shadow-2xl p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
        {/* Opponents row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {opponents.map((seat) => {
            const active = state.status === 'playing' && state.turnSeatIndex === seat.seatIndex;
            const isPrevSeat = seat.seatIndex === (state.mySeatIndex + 3) % 4;
            const clickableDiscard = isPrevSeat && state.canTakeDiscard && seat.lastDiscard;
            return (
              <div
                key={seat.seatIndex}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-all ${
                  active
                    ? 'bg-amber-400/20 border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                    : 'bg-black/25 border-white/15'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar name={seat.displayName} color={seat.color} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-white truncate">
                        {seat.displayName}
                      </span>
                      {seat.team && (
                        <span
                          className={`text-[9px] font-bold px-1 rounded ${
                            seat.team === 'A'
                              ? 'bg-blue-500/40 text-blue-100'
                              : 'bg-rose-500/40 text-rose-100'
                          }`}
                        >
                          T{seat.team}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-emerald-100/80 font-mono-tabular">
                      {seat.tileCount} taş
                      {seat.opened
                        ? ` · Açtı (${seat.openType === 'pairs' ? 'Çift' : seat.openedSum})`
                        : ''}
                    </div>
                  </div>
                </div>
                {seat.lastDiscard && (
                  <div className="flex flex-col items-center gap-0.5 shrink-0">
                    <OkeyTileChip
                      tile={seat.lastDiscard}
                      okeyRef={state.okeyRef}
                      small
                      onClick={clickableDiscard ? () => onDraw('discard') : undefined}
                    />
                    {clickableDiscard && (
                      <span className="text-[9px] font-semibold text-amber-200">Al</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Center Deck + Action Status + Table Melds */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={!needDraw}
            onClick={() => onDraw('deck')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
              needDraw
                ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 shadow-lg cursor-pointer animate-pulse'
                : 'bg-black/30 border-white/15 text-emerald-100 cursor-default'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{needDraw ? `Ortadan taş çek (${state.deckCount})` : `Deste: ${state.deckCount}`}</span>
          </button>

          {state.canTakeDiscard && state.previousDiscard && (
            <button
              type="button"
              onClick={() => onDraw('discard')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/90 hover:bg-sky-400 text-white text-xs font-semibold shadow-md transition-colors"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Yandan al</span>
            </button>
          )}

          {state.lastEvent && (
            <span className="px-3 py-1 rounded-full bg-black/35 border border-white/15 text-[11px] text-emerald-50">
              {state.lastEvent.text}
            </span>
          )}
        </div>

        {errorText && (
          <div className="mx-auto px-3 py-1 rounded-lg bg-red-500/85 text-white text-xs font-medium">
            {errorText}
          </div>
        )}

        {/* Opened Melds on table */}
        <div className="flex-1 min-h-[110px] max-h-48 overflow-y-auto chat-scroll rounded-2xl bg-black/20 border border-emerald-200/15 p-2.5">
          {state.tableMelds.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-emerald-100/60">
              Henüz el açılmadı. Seri toplamı 101+ veya 5+ çift ile el açabilirsiniz.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {state.tableMelds.map((meld: OpenedMeld) => {
                const owner = state.seats[meld.ownerSeat];
                const canLayoff =
                  needDiscard &&
                  mySeat?.opened &&
                  meld.kind !== 'pair' &&
                  selectedIds.length === 1;
                return (
                  <div
                    key={meld.id}
                    className={`flex flex-col gap-1 p-1.5 rounded-xl bg-black/30 border ${
                      canLayoff ? 'border-amber-300/80' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[9.5px] text-emerald-100/85 px-0.5">
                      <span className="truncate max-w-[90px]">{owner?.displayName}</span>
                      <span className="font-mono-tabular font-semibold">{meld.value}</span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {meld.tiles.map((t) => (
                        <OkeyTileChip key={t.id} tile={t} okeyRef={state.okeyRef} small />
                      ))}
                      {canLayoff && (
                        <button
                          type="button"
                          onClick={() => {
                            onLayoff(meld.id, selectedIds[0]);
                            setSelectedIds([]);
                          }}
                          title="Seçili taşı bu pere işle"
                          className="ml-1 w-6 h-9 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center font-bold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Finished overlay */}
        {state.status === 'finished' && (
          <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#2D3341] border border-[#444D61] rounded-2xl p-4 shadow-2xl space-y-3">
              <div className="flex items-center gap-2 text-amber-300">
                <Trophy className="w-5 h-5" />
                <h3 className="text-base font-bold text-white">{state.winnerText}</h3>
              </div>

              {state.teamScores && (
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-400/35">
                    <div className="text-[11px] text-blue-200">Takım A Ceza</div>
                    <div className="text-lg font-bold text-white font-mono-tabular">
                      {state.teamScores.A}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-400/35">
                    <div className="text-[11px] text-rose-200">Takım B Ceza</div>
                    <div className="text-lg font-bold text-white font-mono-tabular">
                      {state.teamScores.B}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {state.seats.map((seat) => (
                  <div
                    key={seat.seatIndex}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#232732] border border-[#3D4557]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar name={seat.displayName} color={seat.color} size="sm" />
                      <span className="text-xs font-semibold text-white truncate">
                        {seat.displayName} {seat.team ? `(T${seat.team})` : ''}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-bold font-mono-tabular ${
                        seat.penalty < 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {seat.penalty > 0 ? `+${seat.penalty}` : seat.penalty}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onRematch}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-semibold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Yeni el</span>
                </button>
                <button
                  type="button"
                  onClick={onLeave}
                  className="px-3.5 py-2 rounded-xl bg-[#343B4A] hover:bg-[#3D4557] text-[#E5EAF2] border border-[#444D61] text-xs font-medium"
                >
                  Çıkış
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Staged Melds Preview Bar */}
      {stagedMelds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#232732] border border-[#444D61] rounded-xl">
          <span className="text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
            Hazırlanan Perler (≈ {stagedTotal} puan):
          </span>
          {stagedMelds.map((ids, idx) => (
            <div
              key={idx}
              className="flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-[#2D3341] border border-emerald-400/40"
            >
              {ids.map((id) => {
                const t = rackMap.get(id);
                return t ? <OkeyTileChip key={id} tile={t} okeyRef={state.okeyRef} small /> : null;
              })}
              <button
                type="button"
                onClick={() => setStagedMelds((prev) => prev.filter((_, i) => i !== idx))}
                className="ml-1 p-0.5 text-rose-300 hover:text-rose-200"
                title="Peri geri al"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Wooden Rack (Istaka) & Controls */}
      <div className="rounded-2xl bg-gradient-to-b from-[#8A5A35] via-[#714728] to-[#57351D] border-2 border-[#A67349] shadow-xl p-2.5 sm:p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full font-semibold ${
                needDraw
                  ? 'bg-amber-400 text-slate-950'
                  : needDiscard
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-black/35 text-amber-50'
              }`}
            >
              {needDraw
                ? 'Taş çekme sırası sende'
                : needDiscard
                  ? 'Per açabilir veya 1 taş atabilirsin'
                  : `Sıra: ${state.seats[state.turnSeatIndex]?.displayName ?? '...'}`}
            </span>
            {mySeat?.opened && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-400/40 text-emerald-200">
                El açık ({mySeat.openType === 'pairs' ? 'Çift' : mySeat.openedSum})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSortMode((m) => (m === 'series' ? 'pairs' : 'series'))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/35 hover:bg-black/50 text-amber-50 text-[11px] font-medium"
            >
              <ArrowUpDown className="w-3 h-3" />
              <span>{sortMode === 'series' ? 'Çift Diz' : 'Seri Diz'}</span>
            </button>
            <button
              type="button"
              disabled={selectedIds.length < 2}
              onClick={addSelectedAsMeld}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[11px] font-medium"
            >
              <Plus className="w-3 h-3" />
              <span>Per Ekle ({selectedIds.length})</span>
            </button>
            <button
              type="button"
              disabled={!needDiscard || (stagedMelds.length === 0 && selectedIds.length < 3)}
              onClick={handleOpenSeries}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-45 text-white keep-white text-[11px] font-semibold"
            >
              <Sparkles className="w-3 h-3" />
              <span>{mySeat?.opened ? 'Per İndir' : `El Aç (${stagedTotal})`}</span>
            </button>
            <button
              type="button"
              disabled={!needDiscard || (stagedMelds.length < 5 && !(mySeat?.opened && mySeat.openType === 'pairs'))}
              onClick={handleOpenPairs}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-45 text-white text-[11px] font-medium"
            >
              <Check className="w-3 h-3" />
              <span>Çift Aç</span>
            </button>
            <button
              type="button"
              disabled={!needDiscard || selectedIds.length !== 1}
              onClick={handleDiscardSelected}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 text-[11px] font-bold"
            >
              <Send className="w-3 h-3" />
              <span>Taşı At</span>
            </button>
          </div>
        </div>

        {/* Rack Tiles */}
        <div className="flex flex-wrap gap-1.5 min-h-[58px] p-2 rounded-xl bg-[#3B2413]/55 border border-[#4E3019]">
          {sortedRack.map((tile) => (
            <OkeyTileChip
              key={tile.id}
              tile={tile}
              okeyRef={state.okeyRef}
              selected={selectedIds.includes(tile.id)}
              inGroup={stagedIdSet.has(tile.id)}
              onClick={() => toggleSelect(tile.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
