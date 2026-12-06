// @harness-uid u_z5mke6ekqv
// FEN parsing for the inline chess board (PR 632 batch F).
import type {
	ChessColor,
	ChessPiece,
	ChessPieceType,
	ChessPosition,
	ChessSquare
} from './hubChessFen.types';

const pieceTypes: Record<string, ChessPieceType> = {
	k: 'king',
	q: 'queen',
	r: 'rook',
	b: 'bishop',
	n: 'knight',
	p: 'pawn'
};

/** Unicode chess glyphs; the text presentation selector keeps them from rendering as emoji. */
const glyphs: Record<ChessColor, Record<ChessPieceType, string>> = {
	white: { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
	black: { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' }
};

export function pieceGlyph(piece: ChessPiece): string {
	return `${glyphs[piece.color][piece.type]}︎`;
}

export function pieceLabel(piece: ChessPiece): string {
	return `${piece.color} ${piece.type}`;
}

function parseRank(text: string, rankIndex: number): ChessSquare[] | undefined {
	const files = 'abcdefgh';
	const squares: ChessSquare[] = [];
	for (const char of text) {
		const emptyCount = Number(char);
		if (Number.isInteger(emptyCount) && emptyCount >= 1 && emptyCount <= 8) {
			for (let i = 0; i < emptyCount; i += 1) squares.push({ square: '' });
			continue;
		}
		const type = pieceTypes[char.toLowerCase()];
		if (!type) return undefined;
		const color: ChessColor = char === char.toUpperCase() ? 'white' : 'black';
		squares.push({ square: '', piece: { color, type } });
	}
	if (squares.length !== 8) return undefined;
	const rank = 8 - rankIndex;
	return squares.map((entry, file) => ({ ...entry, square: `${files[file]}${rank}` }));
}

/** Parses the piece placement and side to move of a FEN; undefined when it is malformed. */
export function parseFen(fen: string): ChessPosition | undefined {
	const [placement, turn] = fen.trim().split(/\s+/);
	const rows = placement?.split('/') ?? [];
	if (rows.length !== 8 || (turn !== 'w' && turn !== 'b')) return undefined;
	const ranks: ChessSquare[][] = [];
	for (let index = 0; index < 8; index += 1) {
		const rank = parseRank(rows[index] ?? '', index);
		if (!rank) return undefined;
		ranks.push(rank);
	}
	return { ranks, turn: turn === 'w' ? 'white' : 'black' };
}

/** a1 is a dark square; a square is light when its file and rank numbers have the same parity. */
export function isLightSquare(square: string): boolean {
	const file = square.charCodeAt(0) - 97;
	const rank = Number(square.charAt(1));
	return (file + rank) % 2 === 0;
}
