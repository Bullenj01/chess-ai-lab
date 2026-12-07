import type { Color, Move, PieceSymbol, Square } from 'https://esm.sh/chess.js@1.1.0';

export type GameState =
  | 'IDLE'
  | 'PIECE_SELECTED'
  | 'MOVING'
  | 'BATTLE'
  | 'PROMOTION'
  | 'GAME_OVER';

export type GameMode = '1v1' | '1vCPU';

export type BattleSpeed = 'cinematic' | 'fast';

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: Color;
}

export interface CapturedCounts {
  w: PieceSymbol[];
  b: PieceSymbol[];
}

export interface GameOutcome {
  winner: Color | 'draw';
  reason: 'checkmate' | 'stalemate' | 'draw' | 'threefold' | 'insufficient';
  label: string;
}

export interface GameHudSnapshot {
  gameState: GameState;
  turn: Color;
  inCheck: boolean;
  checkedKingSquare: Square | null;
  moveCount: number;
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  lastMove: Move | null;
  outcome: GameOutcome | null;
  pendingPromotion: PendingPromotion | null;
  cpuThinking: boolean;
}

export const BOARD_TILE_SIZE = 2.0;
export const BOARD_HALF_SPAN = (8 * BOARD_TILE_SIZE) / 2;
