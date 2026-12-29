import { RotateCcw, LogOut, Trophy, Users, Layers } from 'lucide-react';
import { Avatar } from './Avatar';
import type { CardSuit, PistiClientState, PlayingCard } from '../lib/gameTypes';

function suitSymbol(suit: CardSuit): string {
  return suit === 'S' ? '♠' : suit === 'H' ? '♥' : suit === 'D' ? '♦' : '♣';
}

function isRedSuit(suit: CardSuit): boolean {
  return suit === 'H' || suit === 'D';
}

function PlayingCardFace({
  card,
  interactive = false,
  disabled = false,
  size = 'md',
  onClick,
}: {
  card: PlayingCard;
  interactive?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
}) {
  const red = isRedSuit(card.suit);
  const symbol = suitSymbol(card.suit);
  const dims =
    size === 'sm'
      ? 'w-11 h-16 text-xs'
      : size === 'lg'
        ? 'w-16 h-24 sm:w-20 sm:h-28 text-base'
        : 'w-14 h-20 sm:w-[68px] sm:h-24 text-sm';

  return (
    <button
      type="button"
      disabled={!interactive || disabled}
      onClick={onClick}
      className={`relative ${dims} rounded-xl bg-white border-2 border-slate-300 shadow-md flex flex-col justify-between p-1.5 select-none transition-all ${
        red ? 'text-rose-600' : 'text-slate-900'
      } ${
        interactive && !disabled
          ? 'hover:-translate-y-2.5 hover:shadow-xl hover:border-amber-400 active:scale-95 cursor-pointer'
          : 'cursor-default'
      } ${disabled && interactive ? 'opacity-65' : ''}`}
    >
      <div className="flex flex-col items-start leading-none font-bold">
        <span>{card.rank}</span>
        <span className="text-[11px]">{symbol}</span>
      </div>
      <div className="self-center text-2xl sm:text-3xl leading-none font-semibold">
        {symbol}
      </div>
      <div className="flex flex-col items-end leading-none font-bold rotate-180">
        <span>{card.rank}</span>
        <span className="text-[11px]">{symbol}</span>
      </div>
    </button>
  );
}

function CardBack({ count }: { count?: number }) {
  return (
    <div className="w-8 h-11 sm:w-9 sm:h-12 rounded-lg bg-gradient-to-br from-[#2E428B] to-[#1B2654] border-2 border-white/80 shadow flex items-center justify-center">
      {typeof count === 'number' ? (
        <span className="text-[11px] font-bold text-white font-mono-tabular">{count}</span>
      ) : (
        <div className="w-4 h-6 rounded border border-white/35 bg-white/10" />
      )}
    </div>
  );
}

export function PistiTable({
  state,
  onPlayCard,
  onRematch,
  onLeave,
  errorText,
}: {
  state: PistiClientState;
  onPlayCard: (cardId: string) => void;
  onRematch: () => void;
  onLeave: () => void;
  errorText?: string;
}) {
  const isMyTurn = state.status === 'playing' && state.turnSeatIndex === state.mySeatIndex;
  const mySeat = state.seats[state.mySeatIndex];

  // Arrange opponents clockwise starting after me
  const opponentSeats = [];
  for (let offset = 1; offset < state.maxPlayers; offset += 1) {
    opponentSeats.push(state.seats[(state.mySeatIndex + offset) % state.maxPlayers]);
  }

  return (
    <div className="h-full flex flex-col gap-3 p-3 sm:p-4 overflow-y-auto chat-scroll">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#2D3341] border border-[#444D61] rounded-xl px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-white truncate">{state.title}</span>
          <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 whitespace-nowrap">
            {state.teamMode ? '2v2 Takımlı' : `${state.maxPlayers} Kişilik`}
          </span>
          <span className="text-[10.5px] text-[#B0BACB] font-mono-tabular whitespace-nowrap">
            El {state.roundNumber} · Deste {state.deckCount}
          </span>
        </div>
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E5EAF2] bg-[#343B4A] hover:bg-red-500/25 hover:text-red-100 border border-[#444D61] rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Masadan ayrıl</span>
        </button>
      </div>

      {/* Main Felt Table */}
      <div className="relative flex-1 min-h-[380px] rounded-3xl bg-gradient-to-br from-[#174E3E] via-[#1B5E4B] to-[#123D31] border-4 border-[#5C3D28] shadow-2xl p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden">
        {/* Subtle felt grain ring */}
        <div className="pointer-events-none absolute inset-4 rounded-2xl border border-emerald-200/15" />

        {/* Opponents row */}
        <div className="relative z-10 flex flex-wrap items-start justify-center gap-3 sm:gap-6">
          {opponentSeats.map((seat) => {
            const active = state.status === 'playing' && state.turnSeatIndex === seat.seatIndex;
            return (
              <div
                key={seat.seatIndex}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-2xl border backdrop-blur-xs transition-all ${
                  active
                    ? 'bg-amber-400/20 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                    : 'bg-black/25 border-white/15'
                }`}
              >
                <Avatar name={seat.displayName} color={seat.color} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-white truncate max-w-[110px]">
                      {seat.displayName}
                    </span>
                    {seat.team && (
                      <span
                        className={`text-[9.5px] font-bold px-1 rounded ${
                          seat.team === 'A'
                            ? 'bg-blue-500/35 text-blue-100'
                            : 'bg-rose-500/35 text-rose-100'
                        }`}
                      >
                        T{seat.team}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-emerald-100/80 font-mono-tabular">
                    Toplanan: {seat.capturedCount}
                    {seat.pistiCount + seat.valePistiCount > 0 &&
                      ` · Pişti: ${seat.pistiCount + seat.valePistiCount}`}
                  </div>
                </div>
                <CardBack count={seat.cardCount} />
              </div>
            );
          })}
        </div>

        {/* Center Pile + Deck */}
        <div className="relative z-10 flex flex-col items-center justify-center gap-3 my-2">
          {state.lastEvent && (
            <div
              className={`px-3 py-1 rounded-full text-xs font-medium border backdrop-blur-xs text-center ${
                state.lastEvent.kind === 'pisti'
                  ? 'bg-amber-400/90 border-amber-200 text-slate-950 font-bold shadow-lg animate-bounce'
                  : 'bg-black/35 border-white/15 text-emerald-50'
              }`}
            >
              {state.lastEvent.text}
            </div>
          )}

          <div className="flex items-center justify-center gap-6 sm:gap-10">
            {/* Deck */}
            <div className="flex flex-col items-center gap-1">
              <div className="relative w-14 h-20 sm:w-[68px] sm:h-24 rounded-xl bg-gradient-to-br from-[#2E428B] to-[#1A2552] border-2 border-white/80 shadow-lg flex items-center justify-center">
                <div className="text-center">
                  <Layers className="w-4 h-4 text-white/80 mx-auto mb-0.5" />
                  <span className="text-xs font-bold text-white font-mono-tabular">
                    {state.deckCount}
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-emerald-100/80">Deste</span>
            </div>

            {/* Center pile */}
            <div className="flex flex-col items-center gap-1">
              <div className="relative w-16 h-24 sm:w-20 sm:h-28 flex items-center justify-center">
                {state.pileHiddenCount > 0 && (
                  <div className="absolute -left-1.5 top-1 w-16 h-24 sm:w-20 sm:h-28 rounded-xl bg-gradient-to-br from-[#2E428B] to-[#1A2552] border-2 border-white/70 shadow-md -rotate-6" />
                )}
                {state.topCard ? (
                  <div className="relative z-10">
                    <PlayingCardFace card={state.topCard} size="lg" />
                  </div>
                ) : (
                  <div className="w-16 h-24 sm:w-20 sm:h-28 rounded-xl border-2 border-dashed border-emerald-200/35 flex items-center justify-center text-[11px] text-emerald-100/60">
                    Boş
                  </div>
                )}
              </div>
              <span className="text-[10.5px] font-medium text-emerald-100 font-mono-tabular">
                Yerde: {state.pileCount} kart
              </span>
            </div>
          </div>

          {errorText && (
            <div className="px-3 py-1 rounded-lg bg-red-500/85 text-white text-xs font-medium">
              {errorText}
            </div>
          )}
        </div>

        {/* My Hand & Turn indicator */}
        <div className="relative z-10 flex flex-col items-center gap-2.5">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span
              className={`px-2.5 py-0.5 rounded-full font-semibold ${
                state.status === 'finished'
                  ? 'bg-amber-400 text-slate-950'
                  : isMyTurn
                    ? 'bg-emerald-400 text-slate-950 shadow-[0_0_16px_rgba(52,211,153,0.65)]'
                    : 'bg-black/35 text-emerald-100'
              }`}
            >
              {state.status === 'finished'
                ? 'Oyun bitti'
                : isMyTurn
                  ? 'Sıra sende! Bir kart oyna'
                  : `Sıra: ${state.seats[state.turnSeatIndex]?.displayName ?? '...'}`}
            </span>
            {mySeat && (
              <span className="px-2 py-0.5 rounded-full bg-black/30 text-emerald-100 font-mono-tabular text-[11px]">
                {mySeat.team ? `Takım ${mySeat.team} · ` : ''}
                Toplanan: {mySeat.capturedCount}
                {mySeat.pistiCount + mySeat.valePistiCount > 0 &&
                  ` · Pişti: ${mySeat.pistiCount + mySeat.valePistiCount}`}
              </span>
            )}
          </div>

          <div className="flex items-end justify-center gap-2 sm:gap-3 min-h-[96px] flex-wrap">
            {state.myHand.map((card) => (
              <PlayingCardFace
                key={card.id}
                card={card}
                interactive={isMyTurn}
                disabled={!isMyTurn}
                onClick={() => onPlayCard(card.id)}
              />
            ))}
          </div>
        </div>

        {/* Finished Scoreboard Overlay */}
        {state.status === 'finished' && (
          <div className="absolute inset-0 z-30 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#2D3341] border border-[#444D61] rounded-2xl p-4 shadow-2xl space-y-3">
              <div className="flex items-center gap-2 text-amber-300">
                <Trophy className="w-5 h-5" />
                <h3 className="text-base font-bold text-white">{state.winnerText}</h3>
              </div>

              {state.teamScores && (
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-400/35">
                    <div className="text-[11px] text-blue-200 flex items-center justify-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Takım A
                    </div>
                    <div className="text-lg font-bold text-white font-mono-tabular">
                      {state.teamScores.A}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-400/35">
                    <div className="text-[11px] text-rose-200 flex items-center justify-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Takım B
                    </div>
                    <div className="text-lg font-bold text-white font-mono-tabular">
                      {state.teamScores.B}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 max-h-52 overflow-y-auto chat-scroll">
                {state.seats.map((seat) => (
                  <div
                    key={seat.seatIndex}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#232732] border border-[#3D4557]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar name={seat.displayName} color={seat.color} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {seat.displayName} {seat.team ? `(T${seat.team})` : ''}
                        </div>
                        {seat.breakdown && (
                          <div className="text-[10px] text-[#94A0B5] font-mono-tabular">
                            A:{seat.breakdown.aces} J:{seat.breakdown.jacks}
                            {seat.breakdown.club2 ? ' ♣2:+2' : ''}
                            {seat.breakdown.diamond10 ? ' ♦10:+3' : ''}
                            {seat.breakdown.pistiPts > 0 ? ` Pişti:+${seat.breakdown.pistiPts}` : ''}
                            {seat.breakdown.mostCardsBonus > 0 ? ' Çoğunluk:+3' : ''}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-sm font-bold text-emerald-300 font-mono-tabular shrink-0">
                      {seat.score}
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
                  <span>Tekrar oyna</span>
                </button>
                <button
                  type="button"
                  onClick={onLeave}
                  className="px-3.5 py-2 rounded-xl bg-[#343B4A] hover:bg-[#3D4557] text-[#E5EAF2] border border-[#444D61] text-xs font-medium transition-colors"
                >
                  Çıkış
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
