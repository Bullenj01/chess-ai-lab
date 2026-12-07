import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'https://esm.sh/chess.js@1.1.0';
import { BOARD_TILE_SIZE, type GameOutcome } from '../types/game';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export function squareToCoords(square: Square): { file: number; rank: number } {
  const file = square.charCodeAt(0) - 97; // 'a' -> 0
  const rank = Number(square[1]) - 1; // '1' -> 0
  return { file, rank };
}

export function coordsToSquare(file: number, rank: number): Square {
  return `${FILES[file]}${RANKS[rank]}` as Square;
}

/**
 * Converts a chess square to world (x, z) coordinates centered around (0, 0).
 * White plays from +z (rank 1 = +7) toward -z (rank 8 = -7).
 */
export function squareToWorld(square: Square): { x: number; z: number } {
  const { file, rank } = squareToCoords(square);
  const x = (file - 3.5) * BOARD_TILE_SIZE;
  const z = (3.5 - rank) * BOARD_TILE_SIZE;
  return { x, z };
}

export class ChessLogic {
  private chess: Chess;

  constructor() {
    this.chess = new Chess();
  }

  public reset(): void {
    this.chess.reset();
  }

  public getTurn(): Color {
    return this.chess.turn();
  }

  public getRawInstance(): Chess {
    return this.chess;
  }

  public getPieceAt(square: Square): { type: PieceSymbol; color: Color } | undefined {
    return this.chess.get(square);
  }

  public getBoardPieces(): Array<{ square: Square; type: PieceSymbol; color: Color }> {
    const pieces: Array<{ square: Square; type: PieceSymbol; color: Color }> = [];
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell) {
          pieces.push(cell);
        }
      }
    }
    return pieces;
  }

  public getLegalMovesForSquare(square: Square): Move[] {
    return this.chess.moves({ verbose: true, square });
  }

  public isPromotionMove(from: Square, to: Square): boolean {
    const moves = this.chess.moves({ verbose: true, square: from });
    return moves.some((m) => m.to === to && Boolean(m.promotion));
  }

  public makeMove(from: Square, to: Square, promotion?: PieceSymbol): Move | null {
    try {
      return this.chess.move({ from, to, promotion });
    } catch {
      return null;
    }
  }

  public getEnPassantCapturedSquare(move: Move): Square | null {
    if (!move.flags.includes('e')) return null;
    const toCoords = squareToCoords(move.to);
    const capturedRank = move.color === 'w' ? toCoords.rank - 1 : toCoords.rank + 1;
    return coordsToSquare(toCoords.file, capturedRank);
  }

  public getCastlingRookMove(move: Move): { from: Square; to: Square } | null {
    if (move.flags.includes('k')) {
      return move.color === 'w' ? { from: 'h1', to: 'f1' } : { from: 'h8', to: 'f8' };
    }
    if (move.flags.includes('q')) {
      return move.color === 'w' ? { from: 'a1', to: 'd1' } : { from: 'a8', to: 'd8' };
    }
    return null;
  }

  public inCheck(): boolean {
    return this.chess.inCheck();
  }

  public getCheckedKingSquare(): Square | null {
    if (!this.chess.inCheck()) return null;
    const turn = this.chess.turn();
    const pieces = this.getBoardPieces();
    const king = pieces.find((p) => p.type === 'k' && p.color === turn);
    return king ? king.square : null;
  }

  public getOutcome(): GameOutcome | null {
    if (!this.chess.isGameOver()) return null;

    if (this.chess.isCheckmate()) {
      const winner: Color = this.chess.turn() === 'w' ? 'b' : 'w';
      return {
        winner,
        reason: 'checkmate',
        label: winner === 'w' ? 'White Wins by Checkmate' : 'Black Wins by Checkmate',
      };
    }

    if (this.chess.isStalemate()) {
      return { winner: 'draw', reason: 'stalemate', label: 'Draw by Stalemate' };
    }

    if (this.chess.isThreefoldRepetition()) {
      return { winner: 'draw', reason: 'threefold', label: 'Draw by Repetition' };
    }

    if (this.chess.isInsufficientMaterial()) {
      return { winner: 'draw', reason: 'insufficient', label: 'Draw — Insufficient Material' };
    }

    return { winner: 'draw', reason: 'draw', label: 'Match Drawn' };
  }
}
