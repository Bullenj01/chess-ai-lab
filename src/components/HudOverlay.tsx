import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  RefreshCw,
  Volume2,
  VolumeX,
  Swords,
  Cpu,
  Users,
} from 'lucide-react';
import type { PieceSymbol } from 'https://esm.sh/chess.js@1.1.0';
import type { BattleSpeed, GameHudSnapshot, GameMode } from '../types/game';

interface HudOverlayProps {
  hud: GameHudSnapshot;
  mode: GameMode;
  battleSpeed: BattleSpeed;
  muted: boolean;
  onModeChange: (mode: GameMode) => void;
  onBattleSpeedChange: (speed: BattleSpeed) => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onNewGame: () => void;
  onSelectPromotion: (piece: PieceSymbol) => void;
}

const PIECE_GLYPHS: Record<PieceSymbol, { w: string; b: string; label: string }> = {
  q: { w: '♕', b: '♛', label: 'Queen' },
  r: { w: '♖', b: '♜', label: 'Rook' },
  b: { w: '♗', b: '♝', label: 'Bishop' },
  n: { w: '♘', b: '♞', label: 'Knight' },
  p: { w: '♙', b: '♟', label: 'Pawn' },
  k: { w: '♔', b: '♚', label: 'King' },
};

const PROMOTION_CHOICES: PieceSymbol[] = ['q', 'r', 'b', 'n'];

export function HudOverlay({
  hud,
  mode,
  battleSpeed,
  muted,
  onModeChange,
  onBattleSpeedChange,
  onToggleMute,
  onResetCamera,
  onNewGame,
  onSelectPromotion,
}: HudOverlayProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [gameOverDismissed, setGameOverDismissed] = useState(false);

  // Reset dismissal when a new game starts or outcome clears
  useEffect(() => {
    if (!hud.outcome) {
      setGameOverDismissed(false);
    }
  }, [hud.outcome]);

  // Keyboard shortcut 'H' to toggle HUD dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const turnLabel = hud.outcome
    ? 'Match Complete'
    : hud.cpuThinking
    ? 'CPU Thinking...'
    : hud.turn === 'w'
    ? "White's Turn"
    : "Black's Turn";

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Row: Minimal Status (Left) & Captured Tray (Right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Status Surface */}
        <div className="pointer-events-auto flex items-center gap-3.5 rounded-lg border border-white/12 bg-[#0e0f14]/90 px-4 py-2.5 shadow-lg">
          <h1
            className="text-base font-semibold tracking-wide text-[#f3efe6] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Wizard Chess
          </h1>
          <span className="h-4 w-px bg-white/15" aria-hidden="true" />
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[#e5dfd3] whitespace-nowrap">
            <span
              className={`inline-block h-3 w-3 rounded-xs border ${
                hud.turn === 'w'
                  ? 'border-[#d4a94e] bg-[#ece4d4]'
                  : 'border-[#9ca3af] bg-[#1b1e26]'
              }`}
              aria-hidden="true"
            />
            <span className="font-medium">{turnLabel}</span>
            {hud.inCheck && !hud.outcome && (
              <>
                <span className="text-white/30" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-[#f87171]">Check</span>
              </>
            )}
            <span className="text-white/30 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-[#9ca3af] tabular-nums hidden sm:inline">
              Move {Math.floor(hud.moveCount / 2) + 1}
            </span>
          </div>
        </div>

        {/* Top-Right Compact Captured Pieces Tray */}
        {(hud.capturedByWhite.length > 0 || hud.capturedByBlack.length > 0) && (
          <div className="pointer-events-auto flex flex-col items-end gap-1 rounded-lg border border-white/12 bg-[#0e0f14]/90 px-3.5 py-2 shadow-lg">
            {hud.capturedByWhite.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-[#c7ccd6] whitespace-nowrap">
                <span className="text-[#9ca3af]">White</span>
                <span aria-hidden="true" className="text-white/25">
                  /
                </span>
                <span className="text-base leading-none tracking-wider text-[#d1d5db]">
                  {hud.capturedByWhite.map((p, idx) => (
                    <span key={`${p}-${idx}`}>{PIECE_GLYPHS[p].b}</span>
                  ))}
                </span>
              </div>
            )}
            {hud.capturedByBlack.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-[#e7decb] whitespace-nowrap">
                <span className="text-[#9ca3af]">Black</span>
                <span aria-hidden="true" className="text-white/25">
                  /
                </span>
                <span className="text-base leading-none tracking-wider text-[#ebd5a7]">
                  {hud.capturedByBlack.map((p, idx) => (
                    <span key={`${p}-${idx}`}>{PIECE_GLYPHS[p].w}</span>
                  ))}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Centered Pawn Promotion Modal */}
      {hud.gameState === 'PROMOTION' && hud.pendingPromotion && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#d4a94e]/40 bg-[#12131a] p-6 shadow-2xl">
            <h2
              className="text-center text-xl font-semibold text-[#f3efe6]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Promote Pawn
            </h2>
            <p className="mt-1 text-center text-sm text-[#9ca3af]">
              Choose the stone piece to replace your advancing pawn.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PROMOTION_CHOICES.map((piece) => {
                const glyph =
                  hud.pendingPromotion!.color === 'w'
                    ? PIECE_GLYPHS[piece].w
                    : PIECE_GLYPHS[piece].b;
                return (
                  <button
                    key={piece}
                    type="button"
                    onClick={() => onSelectPromotion(piece)}
                    className="flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-lg border border-white/12 bg-[#1a1c26] px-3 py-3 text-[#f3efe6] transition-colors hover:border-[#d4a94e] hover:bg-[#232634] focus-visible:outline-2 focus-visible:outline-[#d4a94e]"
                  >
                    <span className="text-3xl leading-none">{glyph}</span>
                    <span className="text-xs font-medium text-[#d6d0c4]">
                      {PIECE_GLYPHS[piece].label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Centered Game Over Modal */}
      {hud.gameState === 'GAME_OVER' && hud.outcome && !gameOverDismissed && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#d4a94e]/45 bg-[#12131a] p-6 text-center shadow-2xl">
            <h2
              className="text-2xl font-semibold text-[#f3efe6]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.outcome.label}
            </h2>
            <p className="mt-2 text-sm text-[#9ca3af] tabular-nums">
              Completed in {Math.ceil(hud.moveCount / 2)} turns
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNewGame}
                className="min-h-[42px] rounded-lg bg-[#d4a94e] px-5 py-2 text-sm font-semibold text-[#111217] transition-colors hover:bg-[#e1ba67] whitespace-nowrap"
              >
                New Game
              </button>
              <button
                type="button"
                onClick={() => setGameOverDismissed(true)}
                className="min-h-[42px] rounded-lg border border-white/15 bg-[#1b1d26] px-4 py-2 text-sm font-medium text-[#e5dfd3] transition-colors hover:bg-[#252834] whitespace-nowrap"
              >
                Inspect Board
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Collapsible Control Dock */}
      <div className="flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/12 bg-[#0e0f14]/90 px-3 py-1 text-xs font-medium text-[#c7c1b5] transition-colors hover:text-[#f3efe6]"
          aria-label={dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        <div
          className={`pointer-events-auto transition-transform duration-200 ${
            dockCollapsed ? 'translate-y-24 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0e0f14]/92 px-3 py-2 shadow-xl">
            {/* Mode Toggle: 1v1 Local vs 1vCPU */}
            <div className="flex items-center rounded-lg bg-[#171922] p-0.5 border border-white/8">
              <button
                type="button"
                onClick={() => onModeChange('1vCPU')}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === '1vCPU'
                    ? 'bg-[#d4a94e] text-[#111217]'
                    : 'text-[#c7c1b5] hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>1vCPU</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('1v1')}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === '1v1'
                    ? 'bg-[#d4a94e] text-[#111217]'
                    : 'text-[#c7c1b5] hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>1v1 Local</span>
              </button>
            </div>

            <span className="h-5 w-px bg-white/12 hidden sm:inline-block" aria-hidden="true" />

            {/* Battle Speed Toggle */}
            <div className="flex items-center rounded-lg bg-[#171922] p-0.5 border border-white/8">
              <button
                type="button"
                onClick={() => onBattleSpeedChange('cinematic')}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  battleSpeed === 'cinematic'
                    ? 'bg-[#282b38] text-[#f3efe6] border border-white/15'
                    : 'text-[#9ca3af] hover:text-white'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Cinematic</span>
              </button>
              <button
                type="button"
                onClick={() => onBattleSpeedChange('fast')}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  battleSpeed === 'fast'
                    ? 'bg-[#282b38] text-[#f3efe6] border border-white/15'
                    : 'text-[#9ca3af] hover:text-white'
                }`}
              >
                <span>Fast</span>
              </button>
            </div>

            <span className="h-5 w-px bg-white/12 hidden sm:inline-block" aria-hidden="true" />

            {/* Utility Actions */}
            <button
              type="button"
              onClick={onToggleMute}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#171922] px-3 py-1.5 text-xs font-medium text-[#d6d0c4] transition-colors hover:bg-[#222531] whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{muted ? 'Muted' : 'Audio'}</span>
            </button>

            <button
              type="button"
              onClick={onResetCamera}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#171922] px-3 py-1.5 text-xs font-medium text-[#d6d0c4] transition-colors hover:bg-[#222531] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Camera</span>
            </button>

            <button
              type="button"
              onClick={onNewGame}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d4a94e]/35 bg-[#241f15] px-3.5 py-1.5 text-xs font-medium text-[#f1d592] transition-colors hover:bg-[#31291b] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>New Game</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
