declare module 'https://esm.sh/chess.js@1.1.0' {
  export type Color = 'w' | 'b';
  export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  export type Square =
    | 'a1' | 'b1' | 'c1' | 'd1' | 'e1' | 'f1' | 'g1' | 'h1'
    | 'a2' | 'b2' | 'c2' | 'd2' | 'e2' | 'f2' | 'g2' | 'h2'
    | 'a3' | 'b3' | 'c3' | 'd3' | 'e3' | 'f3' | 'g3' | 'h3'
    | 'a4' | 'b4' | 'c4' | 'd4' | 'e4' | 'f4' | 'g4' | 'h4'
    | 'a5' | 'b5' | 'c5' | 'd5' | 'e5' | 'f5' | 'g5' | 'h5'
    | 'a6' | 'b6' | 'c6' | 'd6' | 'e6' | 'f6' | 'g6' | 'h6'
    | 'a7' | 'b7' | 'c7' | 'd7' | 'e7' | 'f7' | 'g7' | 'h7'
    | 'a8' | 'b8' | 'c8' | 'd8' | 'e8' | 'f8' | 'g8' | 'h8';

  export interface Piece {
    type: PieceSymbol;
    color: Color;
  }

  export interface Move {
    color: Color;
    from: Square;
    to: Square;
    piece: PieceSymbol;
    captured?: PieceSymbol;
    promotion?: PieceSymbol;
    flags: string;
    san: string;
    lan: string;
    before: string;
    after: string;
  }

  export class Chess {
    constructor(fen?: string);
    reset(): void;
    load(fen: string): void;
    fen(): string;
    turn(): Color;
    board(): (({ square: Square; type: PieceSymbol; color: Color }) | null)[][];
    get(square: Square): Piece | undefined;
    moves(): string[];
    moves(options: { verbose: true; square?: Square }): Move[];
    moves(options: { verbose?: false; square?: Square }): string[];
    move(move: string | { from: string; to: string; promotion?: PieceSymbol }): Move;
    undo(): Move | null;
    inCheck(): boolean;
    isCheckmate(): boolean;
    isStalemate(): boolean;
    isDraw(): boolean;
    isThreefoldRepetition(): boolean;
    isInsufficientMaterial(): boolean;
    isGameOver(): boolean;
    history(): string[];
    history(options: { verbose: true }): Move[];
  }
}
