import type {
	ChessBoardMove,
	ChessBoardMoveInput,
	ChessMoveValidation,
	ChessSanQuery as SanQuery,
	ChessSquareCoords as Coords
} from './ChessBoard.types';
import { parseFen } from './hubChessFen';
import type { ChessPiece, ChessPieceType, ChessPosition, ChessSquare } from './hubChessFen.types';

const SQUARE_RE = /^[a-h][1-8]$/;
const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i;
const SAN_RE = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=[QRBN])?$/;
const SAN_PIECES: Record<string, ChessPieceType> = {
	K: 'king',
	Q: 'queen',
	R: 'rook',
	B: 'bishop',
	N: 'knight'
};

const fail = (reason: string): ChessMoveValidation => ({ legal: false, reason });

function toCoords(square: string): Coords | undefined {
	if (!SQUARE_RE.test(square)) return undefined;
	return { file: square.charCodeAt(0) - 97, rank: Number(square.charAt(1)) };
}

function pieceAt(pos: ChessPosition, square: string): ChessPiece | undefined {
	const c = toCoords(square);
	return c ? pos.ranks[8 - c.rank]?.[c.file]?.piece : undefined;
}

function isPathClear(pos: ChessPosition, from: Coords, to: Coords): boolean {
	const df = Math.sign(to.file - from.file);
	const dr = Math.sign(to.rank - from.rank);
	let file = from.file + df;
	let rank = from.rank + dr;
	while (file !== to.file || rank !== to.rank) {
		if (pos.ranks[8 - rank]?.[file]?.piece) return false;
		file += df;
		rank += dr;
	}
	return true;
}

function canPawnReach(pos: ChessPosition, piece: ChessPiece, from: Coords, to: Coords): boolean {
	const dir = piece.color === 'white' ? 1 : -1;
	const df = to.file - from.file;
	const dr = to.rank - from.rank;
	const hasTarget = Boolean(pos.ranks[8 - to.rank][to.file].piece);
	if (Math.abs(df) === 1) return dr === dir && hasTarget;
	if (df !== 0 || hasTarget) return false;
	if (dr === dir) return true;
	const start = piece.color === 'white' ? 2 : 7;
	return dr === 2 * dir && from.rank === start && isPathClear(pos, from, to);
}

function canSliderReach(
	pos: ChessPosition,
	type: ChessPieceType,
	from: Coords,
	to: Coords
): boolean {
	const df = Math.abs(to.file - from.file);
	const dr = Math.abs(to.rank - from.rank);
	const straight = df === 0 || dr === 0;
	const diagonal = df === dr && df > 0;
	if (type === 'rook') return straight && isPathClear(pos, from, to);
	if (type === 'bishop') return diagonal && isPathClear(pos, from, to);
	return (straight || diagonal) && isPathClear(pos, from, to);
}

function canKingReach(pos: ChessPosition, from: Coords, to: Coords): boolean {
	const df = Math.abs(to.file - from.file);
	const dr = Math.abs(to.rank - from.rank);
	return (df <= 1 && dr <= 1) || (dr === 0 && df === 2 && isPathClear(pos, from, to));
}

function canPieceReach(pos: ChessPosition, piece: ChessPiece, from: Coords, to: Coords): boolean {
	if (piece.type === 'pawn') return canPawnReach(pos, piece, from, to);
	if (piece.type === 'king') return canKingReach(pos, from, to);
	if (piece.type === 'knight') {
		const df = Math.abs(to.file - from.file);
		const dr = Math.abs(to.rank - from.rank);
		return (df === 1 && dr === 2) || (df === 2 && dr === 1);
	}
	return canSliderReach(pos, piece.type, from, to);
}

function parseUci(raw: string | undefined): { from: string; to: string; uci: string } | undefined {
	const m = raw ? UCI_RE.exec(raw.trim()) : null;
	return m
		? { from: m[1].toLowerCase(), to: m[2].toLowerCase(), uci: m[0].toLowerCase() }
		: undefined;
}

function cleanSquare(value: string | undefined, fallback: string | undefined): string | undefined {
	return value ? value.trim().toLowerCase() : fallback;
}

function normalizeObjectMove(input: ChessBoardMove): ChessBoardMove | undefined {
	const uci = parseUci(input.uci);
	const from = cleanSquare(input.from, uci ? uci.from : undefined);
	const to = cleanSquare(input.to, uci ? uci.to : undefined);
	const fallbackSan = from && to ? `${from}-${to}` : '';
	const san = input.san.trim() || fallbackSan;
	return san ? { ...input, san, from, to } : undefined;
}

export function normalizeChessMove(
	input: ChessBoardMoveInput | null | undefined
): ChessBoardMove | undefined {
	if (!input) return undefined;
	if (typeof input !== 'string') return normalizeObjectMove(input);
	const text = input.trim();
	if (!text) return undefined;
	const uci = parseUci(text);
	return uci ? { san: text, ...uci } : { san: text };
}

function validateCoordinateMove(
	pos: ChessPosition,
	move: ChessBoardMove,
	fromSq: string,
	toSq: string
): ChessMoveValidation {
	const from = toCoords(fromSq);
	const to = toCoords(toSq);
	if (!from || !to || fromSq === toSq) return fail(`Move ${move.san} has invalid coordinates.`);
	const origin = pieceAt(pos, fromSq);
	if (!origin || origin.color !== pos.turn) {
		return fail(`No ${pos.turn} piece on ${fromSq} to play ${move.san}.`);
	}
	const target = pieceAt(pos, toSq);
	if (target && target.color === pos.turn) {
		return fail(`Cannot move onto your own piece on ${toSq}.`);
	}
	return canPieceReach(pos, origin, from, to)
		? { legal: true, move }
		: fail(`Move ${move.san} is not legal in this position.`);
}

function resolveCastle(
	pos: ChessPosition,
	cleaned: string
): { from: string; to: string } | undefined {
	const rank = pos.turn === 'white' ? '1' : '8';
	const origin = `e${rank}`;
	const target = cleaned.length === 3 ? `g${rank}` : `c${rank}`;
	const king = pieceAt(pos, origin);
	if (!king || king.type !== 'king' || king.color !== pos.turn) return undefined;
	return isPathClear(pos, toCoords(origin)!, toCoords(target)!)
		? { from: origin, to: target }
		: undefined;
}

function parseSanQuery(pos: ChessPosition, cleaned: string): SanQuery | undefined {
	const m = SAN_RE.exec(cleaned);
	if (!m) return undefined;
	const target = m[5];
	const coords = toCoords(target);
	const targetPiece = pieceAt(pos, target);
	const hasEnemy = Boolean(targetPiece && targetPiece.color !== pos.turn);
	if (!coords || Boolean(m[4]) !== hasEnemy || targetPiece?.color === pos.turn) return undefined;
	return { type: m[1] ? SAN_PIECES[m[1]] : 'pawn', file: m[2], rank: m[3], target, coords };
}

function matchesSanCandidate(pos: ChessPosition, cell: ChessSquare, query: SanQuery): boolean {
	const piece = cell.piece;
	if (!piece || piece.color !== pos.turn || piece.type !== query.type) return false;
	if (query.file && cell.square[0] !== query.file) return false;
	if (query.rank && cell.square[1] !== query.rank) return false;
	const origin = toCoords(cell.square);
	return Boolean(origin && canPieceReach(pos, piece, origin, query.coords));
}

function resolveSanMove(pos: ChessPosition, san: string): { from: string; to: string } | undefined {
	const cleaned = san.replace(/[+#!?]+$/g, '').trim();
	if (/^(O-O|0-0)(-O|-0)?$/.test(cleaned)) return resolveCastle(pos, cleaned);
	const query = parseSanQuery(pos, cleaned);
	if (!query) return undefined;
	const hit = pos.ranks.flat().find((cell) => matchesSanCandidate(pos, cell, query));
	return hit ? { from: hit.square, to: query.target } : undefined;
}

export function validateChessMove(
	fen?: string | null,
	input?: ChessBoardMoveInput | null
): ChessMoveValidation {
	const pos = fen ? parseFen(fen) : undefined;
	if (!pos) return fail('Chess position unavailable.');
	const move = normalizeChessMove(input);
	if (!move) return fail('Move is empty or malformed.');
	if (move.legal === false) return fail(`Move ${move.san} is not legal in this position.`);
	if (move.from && move.to) return validateCoordinateMove(pos, move, move.from, move.to);
	const resolved = resolveSanMove(pos, move.san);
	return resolved
		? { legal: true, move: { ...move, ...resolved } }
		: fail(`Move ${move.san} is not legal in this position.`);
}

export function isSameChessMove(a?: ChessBoardMove, b?: ChessBoardMove): boolean {
	if (!a || !b) return false;
	if (a.from && a.to && b.from && b.to) return a.from === b.from && a.to === b.to;
	return a.san.trim() === b.san.trim();
}

export function nextMoveFocusIndex(i: number, key: string, count: number): number | undefined {
	if (count <= 0) return undefined;
	if (key === 'ArrowRight' || key === 'ArrowDown') return (i + 1) % count;
	if (key === 'ArrowLeft' || key === 'ArrowUp') return (i - 1 + count) % count;
	if (key === 'Home') return 0;
	return key === 'End' ? count - 1 : undefined;
}
