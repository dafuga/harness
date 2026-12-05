// @harness-uid u_z5mke6ekqv
// Types for the inline chess board (PR 632 batch F).
export type ChessColor = 'white' | 'black';
export type ChessPieceType = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export interface ChessPiece {
	color: ChessColor;
	type: ChessPieceType;
}

export interface ChessSquare {
	square: string;
	piece?: ChessPiece;
}

export interface ChessPosition {
	/** Eight ranks, rank 8 first, each with files a to h. */
	ranks: ChessSquare[][];
	turn: ChessColor;
}
