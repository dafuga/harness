import type { ChessPieceType, ChessPosition } from './hubChessFen.types';

/** Internal board coordinates for move validation. */
export interface ChessSquareCoords {
	file: number;
	rank: number;
}

/** Parsed FEN board position, castling rights, and en-passant target. */
export interface ChessBoardState {
	pos: ChessPosition;
	castling: string;
	ep?: ChessSquareCoords;
}

/** Parsed Standard Algebraic Notation query for move validation. */
export interface ChessSanQuery {
	type: ChessPieceType;
	file?: string;
	rank?: string;
	target: string;
	coords: ChessSquareCoords;
}

/** A chess move with algebraic SAN text and optional board coordinates. */
export interface ChessBoardMove {
	/** Standard Algebraic Notation or display label (e.g. "3…Bf5", "Nc3", "e4"). */
	san: string;
	/** Optional origin square in algebraic coordinates (e.g. "b1"). */
	from?: string;
	/** Optional destination square in algebraic coordinates (e.g. "c3"). */
	to?: string;
	/** Optional UCI coordinate notation (e.g. "b1c3", "e7e8q"). */
	uci?: string;
	/** Optional human-readable label for a suggested move button. */
	label?: string;
	/** Optional short note shown alongside a suggested move. */
	note?: string;
	/** Optional explicit legality override from an upstream engine or caller. */
	legal?: boolean;
}

/** Input shape accepted for yourMove or each entry in suggestedMoves. */
export type ChessBoardMoveInput = ChessBoardMove | string;

/** Result of validating a candidate move against a parsed FEN position. */
export interface ChessMoveValidation {
	legal: boolean;
	move?: ChessBoardMove;
	reason?: string;
}

/** Props for the shared ChessBoard component (Opus arch.js contract). */
export interface ChessBoardProps {
	/** FEN position string (Opus contract: "position"). */
	position?: string | null;
	/** Compatibility alias for HubChessBoard callers passing `fen`. */
	fen?: string | null;
	/** Last move played on the board (Opus contract: "last move"). */
	lastMove?: { from?: string; to: string; san: string } | null;
	/** Move currently picked by the user (Opus contract: "your move"). */
	yourMove?: ChessBoardMoveInput | null;
	/** Candidate moves offered for quick selection (Opus contract: "suggested moves"). */
	suggestedMoves?: readonly ChessBoardMoveInput[];
	/** Optional board caption forwarded to HubChessBoard. */
	caption?: string;
	/** Explicit message shown when position data is missing or malformed. */
	unavailableMessage?: string;
	/** Callback fired when a legal move is picked (Opus contract: "move picked"). */
	onMovePicked?: (move: ChessBoardMove) => void | Promise<void>;
}
