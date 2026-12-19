import type {
	ChessBoardMove as Move,
	ChessBoardMoveInput as MoveInput,
	ChessBoardState as State,
	ChessMoveValidation as Result,
	ChessSanQuery as SanQuery,
	ChessSquareCoords as Coords
} from './ChessBoard.types';
import { parseFen } from './hubChessFen';
import type {
	ChessColor,
	ChessPiece,
	ChessPieceType,
	ChessPosition,
	ChessSquare
} from './hubChessFen.types';

const SQUARE_RE = /^[a-h][1-8]$/;
const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i;
const SAN_RE = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=[QRBN])?$/;
const PIECE_MAP = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' } as const;
const CASTLE: Record<ChessColor, Record<number, readonly [string, number, number]>> = {
	white: { 6: ['K', 7, 1], 2: ['Q', 0, -1] },
	black: { 6: ['k', 7, 1], 2: ['q', 0, -1] }
};
const fail = (reason: string): Result => ({ legal: false, reason });
const bad = (san: string): Result => fail(`Move ${san} is not legal in this position.`);
const enemyOf = (c: ChessColor): ChessColor => (c === 'white' ? 'black' : 'white');
const same = (a: Coords | undefined, b: Coords) =>
	Boolean(a && a.file === b.file && a.rank === b.rank);
const isPiece = (p: ChessPiece | undefined, c: ChessColor, t: ChessPieceType) =>
	Boolean(p && p.color === c && p.type === t);
const toCoords = (sq: string): Coords | undefined =>
	SQUARE_RE.test(sq) ? { file: sq.charCodeAt(0) - 97, rank: Number(sq[1]) } : undefined;
const pieceAt = (pos: ChessPosition, c: Coords) => pos.ranks[8 - c.rank]?.[c.file]?.piece;

function parseState(fen?: string | null): State | undefined {
	const pos = fen ? parseFen(fen) : undefined;
	if (!pos) return undefined;
	const [, , castling = '-', ep = ''] = fen!.trim().split(/\s+/);
	return { pos, castling, ep: toCoords(ep) };
}
function isPathClear(pos: ChessPosition, from: Coords, to: Coords): boolean {
	const [df, dr] = [Math.sign(to.file - from.file), Math.sign(to.rank - from.rank)];
	let [f, r] = [from.file + df, from.rank + dr];
	while (f !== to.file || r !== to.rank) {
		if (pos.ranks[8 - r]?.[f]?.piece) return false;
		f += df;
		r += dr;
	}
	return true;
}
function attacksSlider(
	pos: ChessPosition,
	type: ChessPieceType,
	from: Coords,
	to: Coords
): boolean {
	const [df, dr] = [Math.abs(to.file - from.file), Math.abs(to.rank - from.rank)];
	const [straight, diag] = [df === 0 || dr === 0, df === dr && df > 0];
	if (type === 'rook') return straight && isPathClear(pos, from, to);
	if (type === 'bishop') return diag && isPathClear(pos, from, to);
	return (straight || diag) && isPathClear(pos, from, to);
}
function attacksSquare(pos: ChessPosition, piece: ChessPiece, from: Coords, to: Coords): boolean {
	const [df, dr] = [Math.abs(to.file - from.file), Math.abs(to.rank - from.rank)];
	if (piece.type === 'pawn')
		return df === 1 && to.rank - from.rank === (piece.color === 'white' ? 1 : -1);
	if (piece.type === 'knight') return (df === 1 && dr === 2) || (df === 2 && dr === 1);
	if (piece.type === 'king') return df <= 1 && dr <= 1;
	return attacksSlider(pos, piece.type, from, to);
}
const isAttacked = (pos: ChessPosition, target: Coords, by: ChessColor) =>
	pos.ranks
		.flat()
		.some((c) => c.piece?.color === by && attacksSquare(pos, c.piece, toCoords(c.square)!, target));

function canCastle(s: State, from: Coords, to: Coords): boolean {
	const rank = s.pos.turn === 'white' ? 1 : 8;
	const spec = CASTLE[s.pos.turn][to.file];
	if (!spec || from.file !== 4 || from.rank !== rank || to.rank !== rank) return false;
	const [right, rookFile, step] = spec;
	const rookSq = { file: rookFile, rank };
	if (!s.castling.includes(right) || !isPiece(pieceAt(s.pos, from), s.pos.turn, 'king'))
		return false;
	if (!isPiece(pieceAt(s.pos, rookSq), s.pos.turn, 'rook') || !isPathClear(s.pos, from, rookSq))
		return false;
	const enemy = enemyOf(s.pos.turn);
	return [4, 4 + step, 4 + 2 * step].every((file) => !isAttacked(s.pos, { file, rank }, enemy));
}

function canPawnMove(s: State, piece: ChessPiece, from: Coords, to: Coords): boolean {
	const [dir, start] = piece.color === 'white' ? [1, 2] : [-1, 7];
	const [df, dr] = [to.file - from.file, to.rank - from.rank];
	const target = pieceAt(s.pos, to);
	if (Math.abs(df) === 1) return dr === dir && (Boolean(target) || same(s.ep, to));
	if (df !== 0 || target) return false;
	return dr === dir || (dr === 2 * dir && from.rank === start && isPathClear(s.pos, from, to));
}

function applyMove(pos: ChessPosition, from: Coords, to: Coords): ChessPosition {
	const ranks = pos.ranks.map((r) => r.map((c) => ({ ...c })));
	const mover = ranks[8 - from.rank][from.file].piece;
	const hadTarget = Boolean(ranks[8 - to.rank][to.file].piece);
	ranks[8 - from.rank][from.file].piece = undefined;
	ranks[8 - to.rank][to.file].piece = mover;
	if (mover?.type === 'pawn' && to.file !== from.file && !hadTarget)
		ranks[8 - from.rank][to.file].piece = undefined;
	if (mover?.type === 'king' && Math.abs(to.file - from.file) === 2) {
		const [rf, rt] = to.file === 6 ? [7, 5] : [0, 3];
		ranks[8 - from.rank][rt].piece = ranks[8 - from.rank][rf].piece;
		ranks[8 - from.rank][rf].piece = undefined;
	}
	return { ...pos, ranks };
}

function leavesKingInCheck(pos: ChessPosition, from: Coords, to: Coords): boolean {
	const next = applyMove(pos, from, to);
	const king = next.ranks.flat().find((c) => isPiece(c.piece, pos.turn, 'king'));
	return king ? isAttacked(next, toCoords(king.square)!, enemyOf(pos.turn)) : false;
}
function canMoveLegally(s: State, from: Coords, to: Coords): boolean {
	const piece = pieceAt(s.pos, from);
	if (!piece || piece.color !== s.pos.turn) return false;
	let reaches = false;
	if (piece.type === 'pawn') reaches = canPawnMove(s, piece, from, to);
	else if (piece.type === 'king' && Math.abs(to.file - from.file) === 2)
		reaches = canCastle(s, from, to);
	else reaches = attacksSquare(s.pos, piece, from, to);
	return reaches && !leavesKingInCheck(s.pos, from, to);
}
const parseUci = (raw?: string) => {
	const m = raw ? UCI_RE.exec(raw.trim()) : null;
	return m
		? { from: m[1].toLowerCase(), to: m[2].toLowerCase(), uci: m[0].toLowerCase() }
		: undefined;
};
function normalizeObjectMove(input: Move): Move | undefined {
	const uci = parseUci(input.uci);
	const from = input.from ? input.from.trim().toLowerCase() : uci?.from;
	const to = input.to ? input.to.trim().toLowerCase() : uci?.to;
	const san = input.san.trim() || (from && to ? `${from}-${to}` : '');
	return san ? { ...input, san, from, to } : undefined;
}
export function normalizeChessMove(input?: MoveInput | null): Move | undefined {
	if (!input) return undefined;
	if (typeof input !== 'string') return normalizeObjectMove(input);
	const text = input.trim();
	if (!text) return undefined;
	const uci = parseUci(text);
	return uci ? { san: text, ...uci } : { san: text };
}

function validateCoordMove(s: State, move: Move): Result {
	const [from, to] = [toCoords(move.from!), toCoords(move.to!)];
	if (!from || !to || move.from === move.to)
		return fail(`Move ${move.san} has invalid coordinates.`);
	const origin = pieceAt(s.pos, from);
	if (!origin || origin.color !== s.pos.turn)
		return fail(`No ${s.pos.turn} piece on ${move.from} to play ${move.san}.`);
	if (pieceAt(s.pos, to)?.color === s.pos.turn)
		return fail(`Cannot move onto your own piece on ${move.to}.`);
	return canMoveLegally(s, from, to) ? { legal: true, move } : bad(move.san);
}

function parseSanQuery(s: State, cleaned: string): SanQuery | undefined {
	const m = SAN_RE.exec(cleaned);
	const coords = m ? toCoords(m[5]) : undefined;
	if (!m || !coords) return undefined;
	const targetPiece = pieceAt(s.pos, coords);
	if (targetPiece && targetPiece.color === s.pos.turn) return undefined;
	const hasEnemy = Boolean(targetPiece) || (!m[1] && same(s.ep, coords));
	if (Boolean(m[4]) !== hasEnemy) return undefined;
	const type = m[1] ? PIECE_MAP[m[1] as keyof typeof PIECE_MAP] : 'pawn';
	return { type, file: m[2], rank: m[3], target: m[5], coords };
}
function matchesSan(s: State, cell: ChessSquare, q: SanQuery): boolean {
	if (!isPiece(cell.piece, s.pos.turn, q.type)) return false;
	if ((q.file && cell.square[0] !== q.file) || (q.rank && cell.square[1] !== q.rank)) return false;
	return canMoveLegally(s, toCoords(cell.square)!, q.coords);
}
function resolveSanMove(s: State, san: string): { from: string; to: string } | undefined {
	const cleaned = san.replace(/[+#!?]+$/g, '').trim();
	if (/^(O-O|0-0)(-O|-0)?$/.test(cleaned)) {
		const rank = s.pos.turn === 'white' ? 1 : 8;
		const toFile = cleaned.length === 3 ? 6 : 2;
		return canCastle(s, { file: 4, rank }, { file: toFile, rank })
			? { from: `e${rank}`, to: `${toFile === 6 ? 'g' : 'c'}${rank}` }
			: undefined;
	}
	const q = parseSanQuery(s, cleaned);
	const hit = q ? s.pos.ranks.flat().find((cell) => matchesSan(s, cell, q)) : undefined;
	return hit && q ? { from: hit.square, to: q.target } : undefined;
}

export function validateChessMove(fen?: string | null, input?: MoveInput | null): Result {
	const s = parseState(fen);
	if (!s) return fail('Chess position unavailable.');
	const move = normalizeChessMove(input);
	if (!move) return fail('Move is empty or malformed.');
	if (move.legal === false) return bad(move.san);
	if (move.from && move.to) return validateCoordMove(s, move);
	const resolved = resolveSanMove(s, move.san);
	return resolved ? { legal: true, move: { ...move, ...resolved } } : bad(move.san);
}

export function isSameChessMove(a?: Move, b?: Move): boolean {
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
