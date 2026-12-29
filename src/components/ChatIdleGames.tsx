import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Gamepad2,
  X,
  RotateCcw,
  Pause,
  Play,
  Target,
  Grid3X3,
  Zap,
  Sparkles,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trophy,
} from 'lucide-react';

import type { MiniGameId } from '../lib/gameTypes';

export type MiniGameTab = 'idle' | MiniGameId;

interface ChatIdleGamesProps {
  isPaused: boolean;
  onClose?: () => void;
  compact?: boolean;
  activeTab?: MiniGameTab;
  onTabChange?: (tab: MiniGameTab) => void;
  onScoreSubmit?: (game: MiniGameId, score: number, won?: boolean) => void;
}

const SNAKE_COLS = 14;
const SNAKE_ROWS = 10;

function readBestScore(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(key: string, value: number) {
  try {
    localStorage.setItem(key, String(Math.floor(value)));
  } catch {
    // Ignore storage errors
  }
}

function IdleAmbientStage({ paused, onPickGame }: { paused: boolean; onPickGame: (t: MiniGameTab) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const particles = Array.from({ length: 20 }, (_, i) => ({
      x: (i / 20) * w + Math.random() * 20,
      y: Math.random() * h,
      r: 4 + (i % 5) * 3.5,
      vx: (Math.random() - 0.5) * 0.45,
      vy: -0.25 - Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      accent: i % 3 === 0,
    }));

    let raf = 0;
    let frame = 0;

    const draw = () => {
      frame += 1;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!paused) {
          p.x += p.vx + Math.sin(frame * 0.02 + p.phase) * 0.25;
          p.y += p.vy;
          if (p.y < -p.r * 2) {
            p.y = h + p.r;
            p.x = Math.random() * w;
          }
          if (p.x < -p.r) p.x = w + p.r;
          if (p.x > w + p.r) p.x = -p.r;
        }

        // Subtle connecting lines between nearby orbs
        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 62) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(91, 115, 232, ${(1 - dist / 62) * 0.22})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = p.accent
          ? 'rgba(52, 211, 153, 0.35)'
          : 'rgba(139, 160, 255, 0.28)';
        ctx.fill();
      }

      if (!paused) {
        raf = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [paused]);

  return (
    <div className="relative rounded-xl overflow-hidden bg-[#232732] border border-[#3D4557] h-[136px] flex flex-col items-center justify-center">
      <canvas
        ref={canvasRef}
        width={380}
        height={136}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      <div className="relative z-10 text-center px-3 space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#EEF2F7]">
          <Sparkles className="w-3.5 h-3.5 text-[#A8B8FF]" />
          <span>{paused ? 'Animasyon duraklatıldı' : 'Beklerken mini oyun oyna'}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => onPickGame('reflex')}
            className="px-2.5 py-1 rounded-lg bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[11px] font-medium text-white transition-colors"
          >
            Refleks
          </button>
          <button
            type="button"
            onClick={() => onPickGame('snake')}
            className="px-2.5 py-1 rounded-lg bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[11px] font-medium text-white transition-colors"
          >
            Yılan
          </button>
          <button
            type="button"
            onClick={() => onPickGame('xox')}
            className="px-2.5 py-1 rounded-lg bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[11px] font-medium text-white transition-colors"
          >
            XOX
          </button>
          <button
            type="button"
            onClick={() => onPickGame('jump')}
            className="px-2.5 py-1 rounded-lg bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[11px] font-medium text-white transition-colors"
          >
            Zıpla
          </button>
        </div>
      </div>
    </div>
  );
}

function ReflexMiniGame({
  paused,
  onScoreSubmit,
}: {
  paused: boolean;
  onScoreSubmit?: (game: MiniGameId, score: number, won?: boolean) => void;
}) {
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readBestScore('duman_game_reflex_best'));
  const [timeLeft, setTimeLeft] = useState(20);
  const [orb, setOrb] = useState({ x: 50, y: 50 });
  const submittedRef = useRef(false);

  const moveOrb = useCallback(() => {
    setOrb({
      x: 12 + Math.random() * 76,
      y: 18 + Math.random() * 64,
    });
  }, []);

  useEffect(() => {
    if (!running || paused) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, paused]);

  useEffect(() => {
    if (score > best) {
      setBest(score);
      saveBestScore('duman_game_reflex_best', score);
    }
  }, [score, best]);

  useEffect(() => {
    if (timeLeft === 0 && !running && score > 0 && !submittedRef.current) {
      submittedRef.current = true;
      onScoreSubmit?.('reflex', score, false);
    }
  }, [timeLeft, running, score, onScoreSubmit]);

  const start = () => {
    submittedRef.current = false;
    setScore(0);
    setTimeLeft(20);
    moveOrb();
    setRunning(true);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[#B0BACB] font-mono-tabular px-0.5">
        <span>Skor: <strong className="text-white">{score}</strong></span>
        <span>Süre: <strong className="text-white">{timeLeft}s</strong></span>
        <span className="inline-flex items-center gap-1">
          <Trophy className="w-3 h-3 text-amber-400" />
          <strong className="text-white">{best}</strong>
        </span>
      </div>

      <div className="relative h-[136px] rounded-xl bg-[#232732] border border-[#3D4557] overflow-hidden select-none">
        {running ? (
          <button
            type="button"
            disabled={paused}
            onClick={() => {
              if (paused) return;
              setScore((s) => s + 1);
              moveOrb();
            }}
            style={{ left: `${orb.x}%`, top: `${orb.y}%` }}
            aria-label="Hedefe tıkla"
            className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-emerald-400 hover:bg-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.75)] border-2 border-white/80 transition-transform active:scale-90 cursor-pointer"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            {timeLeft === 0 && (
              <div className="text-xs font-medium text-emerald-300">
                Süre doldu! Skor: {score}
              </div>
            )}
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-medium transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{timeLeft === 0 ? 'Tekrar oyna' : 'Başla'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type Pt = { x: number; y: number };
type Dir = 'up' | 'down' | 'left' | 'right';

function SnakeMiniGame({
  paused,
  onScoreSubmit,
}: {
  paused: boolean;
  onScoreSubmit?: (game: MiniGameId, score: number, won?: boolean) => void;
}) {
  const [snake, setSnake] = useState<Pt[]>([
    { x: 6, y: 5 },
    { x: 5, y: 5 },
    { x: 4, y: 5 },
  ]);
  const [food, setFood] = useState<Pt>({ x: 10, y: 5 });
  const [dir, setDir] = useState<Dir>('right');
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readBestScore('duman_game_snake_best'));
  const dirRef = useRef<Dir>('right');
  const submittedRef = useRef(false);

  useEffect(() => {
    dirRef.current = dir;
  }, [dir]);

  useEffect(() => {
    if (gameOver && score > 0 && !submittedRef.current) {
      submittedRef.current = true;
      onScoreSubmit?.('snake', score, false);
    }
  }, [gameOver, score, onScoreSubmit]);

  const changeDir = useCallback((next: Dir) => {
    const cur = dirRef.current;
    if (
      (cur === 'up' && next === 'down') ||
      (cur === 'down' && next === 'up') ||
      (cur === 'left' && next === 'right') ||
      (cur === 'right' && next === 'left')
    ) {
      return;
    }
    dirRef.current = next;
    setDir(next);
  }, []);

  const spawnFood = useCallback((occupied: Pt[]): Pt => {
    for (let i = 0; i < 60; i += 1) {
      const cand = {
        x: Math.floor(Math.random() * SNAKE_COLS),
        y: Math.floor(Math.random() * SNAKE_ROWS),
      };
      if (!occupied.some((p) => p.x === cand.x && p.y === cand.y)) return cand;
    }
    return { x: 0, y: 0 };
  }, []);

  const start = () => {
    submittedRef.current = false;
    const init = [
      { x: 6, y: 5 },
      { x: 5, y: 5 },
      { x: 4, y: 5 },
    ];
    setSnake(init);
    setFood(spawnFood(init));
    dirRef.current = 'right';
    setDir('right');
    setScore(0);
    setGameOver(false);
    setRunning(true);
  };

  useEffect(() => {
    if (!running || paused || gameOver) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        changeDir('up');
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        changeDir('down');
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        changeDir('left');
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        changeDir('right');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, paused, gameOver, changeDir]);

  useEffect(() => {
    if (!running || paused || gameOver) return;
    const tick = window.setInterval(() => {
      setSnake((prev) => {
        const head = prev[0];
        const d = dirRef.current;
        const nextHead = {
          x: (head.x + (d === 'right' ? 1 : d === 'left' ? -1 : 0) + SNAKE_COLS) % SNAKE_COLS,
          y: (head.y + (d === 'down' ? 1 : d === 'up' ? -1 : 0) + SNAKE_ROWS) % SNAKE_ROWS,
        };
        if (prev.some((p) => p.x === nextHead.x && p.y === nextHead.y)) {
          setGameOver(true);
          setRunning(false);
          return prev;
        }
        const ate = nextHead.x === food.x && nextHead.y === food.y;
        const next = ate ? [nextHead, ...prev] : [nextHead, ...prev.slice(0, -1)];
        if (ate) {
          setFood(spawnFood(next));
          setScore((s) => {
            const ns = s + 1;
            setBest((b) => {
              if (ns > b) {
                saveBestScore('duman_game_snake_best', ns);
                return ns;
              }
              return b;
            });
            return ns;
          });
        }
        return next;
      });
    }, 155);
    return () => window.clearInterval(tick);
  }, [running, paused, gameOver, food, spawnFood]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[#B0BACB] font-mono-tabular px-0.5">
        <span>Skor: <strong className="text-white">{score}</strong></span>
        <span className="inline-flex items-center gap-1">
          <Trophy className="w-3 h-3 text-amber-400" />
          <strong className="text-white">{best}</strong>
        </span>
      </div>

      <div className="relative flex items-center justify-center gap-3">
        <div
          className="relative grid bg-[#232732] border border-[#3D4557] rounded-xl overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${SNAKE_COLS}, 1fr)`,
            gridTemplateRows: `repeat(${SNAKE_ROWS}, 1fr)`,
            width: 196,
            height: 140,
          }}
        >
          {Array.from({ length: SNAKE_COLS * SNAKE_ROWS }).map((_, idx) => {
            const x = idx % SNAKE_COLS;
            const y = Math.floor(idx / SNAKE_COLS);
            const isHead = snake[0]?.x === x && snake[0]?.y === y;
            const isBody = !isHead && snake.some((p) => p.x === x && p.y === y);
            const isFood = food.x === x && food.y === y;
            return (
              <div
                key={idx}
                className={
                  isHead
                    ? 'bg-emerald-400 rounded-[3px]'
                    : isBody
                      ? 'bg-[#5B73E8] rounded-[2px] m-[1px]'
                      : isFood
                        ? 'bg-amber-400 rounded-full m-[2px]'
                        : ''
                }
              />
            );
          })}

          {(!running || gameOver) && (
            <div className="absolute inset-0 bg-[#1B1F2A]/75 flex flex-col items-center justify-center gap-1.5">
              {gameOver && <span className="text-xs font-medium text-red-300">Oyun bitti!</span>}
              <button
                type="button"
                onClick={start}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-[11px] font-medium"
              >
                <Play className="w-3 h-3" />
                <span>{gameOver ? 'Tekrar' : 'Başla'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Compact touch controls for mobile & mouse */}
        <div className="grid grid-cols-3 gap-1 shrink-0">
          <div />
          <button
            type="button"
            onClick={() => changeDir('up')}
            aria-label="Yukarı"
            className="w-7 h-7 flex items-center justify-center rounded-md bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[#EEF2F7]"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => changeDir('left')}
            aria-label="Sol"
            className="w-7 h-7 flex items-center justify-center rounded-md bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[#EEF2F7]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => changeDir('down')}
            aria-label="Aşağı"
            className="w-7 h-7 flex items-center justify-center rounded-md bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[#EEF2F7]"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => changeDir('right')}
            aria-label="Sağ"
            className="w-7 h-7 flex items-center justify-center rounded-md bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] text-[#EEF2F7]"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkXoxWinner(board: Array<'X' | 'O' | null>): 'X' | 'O' | 'draw' | null {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  return board.every(Boolean) ? 'draw' : null;
}

function pickBotMove(board: Array<'X' | 'O' | null>): number {
  const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  // Try winning move
  for (const i of empty) {
    const copy = [...board];
    copy[i] = 'O';
    if (checkXoxWinner(copy) === 'O') return i;
  }
  // Block player win
  for (const i of empty) {
    const copy = [...board];
    copy[i] = 'X';
    if (checkXoxWinner(copy) === 'X') return i;
  }
  if (!board[4]) return 4;
  const corners = [0, 2, 6, 8].filter((i) => !board[i]);
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)] ?? -1;
}

function XoxMiniGame({
  paused,
  onScoreSubmit,
}: {
  paused: boolean;
  onScoreSubmit?: (game: MiniGameId, score: number, won?: boolean) => void;
}) {
  const [board, setBoard] = useState<Array<'X' | 'O' | null>>(() => Array(9).fill(null));
  const [wins, setWins] = useState(0);
  const [losses, setLosses] = useState(0);
  const winner = checkXoxWinner(board);

  const playCell = (idx: number) => {
    if (paused || winner || board[idx]) return;
    const next = [...board];
    next[idx] = 'X';
    const afterPlayer = checkXoxWinner(next);
    if (afterPlayer === 'X') {
      setBoard(next);
      setWins((w) => w + 1);
      onScoreSubmit?.('xox', 10, true);
      return;
    }
    if (afterPlayer === 'draw') {
      setBoard(next);
      onScoreSubmit?.('xox', 3, false);
      return;
    }
    const bot = pickBotMove(next);
    if (bot >= 0) {
      next[bot] = 'O';
      if (checkXoxWinner(next) === 'O') {
        setLosses((l) => l + 1);
        onScoreSubmit?.('xox', 1, false);
      }
    }
    setBoard(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[#B0BACB] font-mono-tabular px-0.5">
        <span>Sen (X): <strong className="text-emerald-300">{wins}</strong></span>
        <span>Bot (O): <strong className="text-[#A8B8FF]">{losses}</strong></span>
        <button
          type="button"
          onClick={() => setBoard(Array(9).fill(null))}
          className="inline-flex items-center gap-1 text-[#B0BACB] hover:text-white"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Sıfırla</span>
        </button>
      </div>

      <div className="flex items-center justify-center gap-3">
        <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[#232732] border border-[#3D4557]">
          {board.map((cell, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => playCell(idx)}
              className={`w-10 h-10 rounded-lg border text-base font-bold transition-colors ${
                cell === 'X'
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : cell === 'O'
                    ? 'bg-[#5B73E8]/20 border-[#5B73E8]/50 text-[#A8B8FF]'
                    : 'bg-[#343B4A] hover:bg-[#3D4557] border-[#444D61] text-white'
              }`}
            >
              {cell}
            </button>
          ))}
        </div>
        <div className="text-xs text-[#B0BACB] max-w-[115px] space-y-2">
          <p className="leading-snug">
            {winner === 'X'
              ? 'Kazandın!'
              : winner === 'O'
                ? 'Bot kazandı.'
                : winner === 'draw'
                  ? 'Berabere!'
                  : 'Sıra sende (X).'}
          </p>
          {winner && (
            <button
              type="button"
              onClick={() => setBoard(Array(9).fill(null))}
              className="px-2.5 py-1 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-[11px] font-medium"
            >
              Yeni el
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function JumpMiniGame({
  paused,
  onScoreSubmit,
}: {
  paused: boolean;
  onScoreSubmit?: (game: MiniGameId, score: number, won?: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readBestScore('duman_game_jump_best'));
  const submittedRef = useRef(false);
  const stateRef = useRef({
    y: 0,
    vy: 0,
    obsX: 340,
    obsW: 16,
    obsH: 22,
    score: 0,
    speed: 3.1,
  });

  useEffect(() => {
    if (gameOver && score > 0 && !submittedRef.current) {
      submittedRef.current = true;
      onScoreSubmit?.('jump', score, false);
    }
  }, [gameOver, score, onScoreSubmit]);

  const jump = useCallback(() => {
    if (!running || paused || gameOver) return;
    if (stateRef.current.y <= 0.5) {
      stateRef.current.vy = 9.4;
    }
  }, [running, paused, gameOver]);

  const start = () => {
    submittedRef.current = false;
    stateRef.current = { y: 0, vy: 0, obsX: 340, obsW: 16, obsH: 22, score: 0, speed: 3.1 };
    setScore(0);
    setGameOver(false);
    setRunning(true);
  };

  useEffect(() => {
    if (!running || paused || gameOver) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'ArrowUp') {
        e.preventDefault();
        jump();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, paused, gameOver, jump]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const groundY = h - 22;
    let raf = 0;

    const render = () => {
      const s = stateRef.current;
      if (running && !paused && !gameOver) {
        s.vy -= 0.58;
        s.y = Math.max(0, s.y + s.vy);
        if (s.y === 0) s.vy = 0;
        s.obsX -= s.speed;
        if (s.obsX < -s.obsW) {
          s.obsX = w + 30 + Math.random() * 120;
          s.obsH = 18 + Math.random() * 18;
          s.score += 1;
          s.speed = Math.min(6.2, s.speed + 0.12);
          setScore(s.score);
          setBest((b) => {
            if (s.score > b) {
              saveBestScore('duman_game_jump_best', s.score);
              return s.score;
            }
            return b;
          });
        }
        // Collision check (player box x: 46..68)
        if (s.obsX < 66 && s.obsX + s.obsW > 46 && s.y < s.obsH - 3) {
          setGameOver(true);
          setRunning(false);
        }
      }

      ctx.clearRect(0, 0, w, h);
      // Ground line
      ctx.strokeStyle = 'rgba(148, 160, 181, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();

      // Player orb (Duman cloudlet)
      const py = groundY - 12 - s.y;
      ctx.fillStyle = '#34D399';
      ctx.beginPath();
      ctx.arc(56, py, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(60, py - 3, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Obstacle
      ctx.fillStyle = '#5B73E8';
      ctx.fillRect(s.obsX, groundY - s.obsH, s.obsW, s.obsH);

      if (running && !paused && !gameOver) {
        raf = requestAnimationFrame(render);
      }
    };

    render();
    return () => cancelAnimationFrame(raf);
  }, [running, paused, gameOver]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[#B0BACB] font-mono-tabular px-0.5">
        <span>Skor: <strong className="text-white">{score}</strong></span>
        <span className="text-[10.5px]">Boşluk / Dokun: Zıpla</span>
        <span className="inline-flex items-center gap-1">
          <Trophy className="w-3 h-3 text-amber-400" />
          <strong className="text-white">{best}</strong>
        </span>
      </div>

      <div
        className="relative h-[136px] rounded-xl bg-[#232732] border border-[#3D4557] overflow-hidden cursor-pointer select-none"
        onClick={jump}
      >
        <canvas ref={canvasRef} width={380} height={136} className="w-full h-full block" />
        {(!running || gameOver) && (
          <div className="absolute inset-0 bg-[#1B1F2A]/65 flex flex-col items-center justify-center gap-2">
            {gameOver && (
              <span className="text-xs font-medium text-red-300">Çarptın! Skor: {score}</span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                start();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] text-white keep-white text-xs font-medium"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{gameOver ? 'Tekrar' : 'Başla'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const TABS: Array<{ id: MiniGameTab; label: string; icon: typeof Gamepad2 }> = [
  { id: 'idle', label: 'Animasyon', icon: Sparkles },
  { id: 'reflex', label: 'Refleks', icon: Target },
  { id: 'snake', label: 'Yılan', icon: Gamepad2 },
  { id: 'xox', label: 'XOX', icon: Grid3X3 },
  { id: 'jump', label: 'Zıpla', icon: Zap },
];

export function ChatIdleGames({
  isPaused,
  onClose,
  compact = false,
  activeTab,
  onTabChange,
  onScoreSubmit,
}: ChatIdleGamesProps) {
  const [internalTab, setInternalTab] = useState<MiniGameTab>(activeTab ?? 'idle');
  const [manualPause, setManualPause] = useState(false);
  const tab = activeTab ?? internalTab;
  const setTab = (next: MiniGameTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const paused = isPaused || manualPause;

  return (
    <div
      className={`w-full ${
        compact ? 'max-w-[420px]' : 'max-w-[520px]'
      } rounded-2xl bg-[#2D3341] border border-[#444D61] shadow-lg overflow-hidden text-left`}
    >
      <div className="px-3 py-2 border-b border-[#3D4557] bg-[#272C38]/75 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Gamepad2 className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
          <span className="text-xs font-semibold text-white truncate">Küçük Oyunlar</span>
          {paused && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/30 whitespace-nowrap">
              Durdu
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setManualPause((v) => !v)}
            title={manualPause ? 'Devam et' : 'Duraklat'}
            aria-label={manualPause ? 'Devam et' : 'Duraklat'}
            className="p-1 rounded-md text-[#B0BACB] hover:text-white hover:bg-[#3D4557] transition-colors"
          >
            {manualPause ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Kapat"
              aria-label="Kapat"
              className="p-1 rounded-md text-[#B0BACB] hover:text-white hover:bg-[#3D4557] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Game tabs */}
      <div className="px-2.5 pt-2 pb-1 flex items-center gap-1 overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#5B73E8] text-white keep-white'
                  : 'bg-[#343B4A] text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className="relative p-3 pt-2">
        {tab === 'idle' && <IdleAmbientStage paused={paused} onPickGame={setTab} />}
        {tab === 'reflex' && <ReflexMiniGame paused={paused} onScoreSubmit={onScoreSubmit} />}
        {tab === 'snake' && <SnakeMiniGame paused={paused} onScoreSubmit={onScoreSubmit} />}
        {tab === 'xox' && <XoxMiniGame paused={paused} onScoreSubmit={onScoreSubmit} />}
        {tab === 'jump' && <JumpMiniGame paused={paused} onScoreSubmit={onScoreSubmit} />}
      </div>
    </div>
  );
}
