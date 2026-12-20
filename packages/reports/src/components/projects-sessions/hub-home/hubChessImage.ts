// @harness-uid u_hubchessimg
import { isLightSquare, parseFen, pieceGlyph, pieceLabel } from './hubChessFen';
import { safeImageUrl } from './imageCardUrl';
import type { ChessPosition, ChessSquare } from './hubChessFen.types';
import type { ChessPictureInput, ChessPictureResult } from './hubChessImage.types';

export type { ChessPictureInput, ChessPictureResult };

const SQUARE_SIZE = 44;
const BOARD_ORIGIN = 22;
const VIEW_SIZE = BOARD_ORIGIN + SQUARE_SIZE * 8 + 10;
const FILES = 'abcdefgh';

function escapeXml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

function squareColor(square: string, highlighted: Set<string>): string {
	if (highlighted.has(square)) return '#dbeafe';
	return isLightSquare(square) ? '#f8fafc' : '#cbd5e1';
}

function renderSquare(cell: ChessSquare, x: number, y: number, highlighted: Set<string>): string {
	const fill = squareColor(cell.square, highlighted);
	const stroke = highlighted.has(cell.square) ? ' stroke="#2563eb" stroke-width="2.5"' : '';
	const rect = `<rect x="${x}" y="${y}" width="${SQUARE_SIZE}" height="${SQUARE_SIZE}" fill="${fill}"${stroke}/>`;
	if (!cell.piece) return rect;
	const glyph = pieceGlyph(cell.piece);
	const text = `<text x="${x + SQUARE_SIZE / 2}" y="${y + SQUARE_SIZE / 2 + 1}" text-anchor="middle" dominant-baseline="central" font-family="ui-serif, Georgia, 'Apple Symbols', serif" font-size="30" fill="#0f172a" aria-label="${escapeXml(pieceLabel(cell.piece))}">${glyph}</text>`;
	return `${rect}${text}`;
}

function renderCoordinates(): string {
	const labels: string[] = [];
	for (let i = 0; i < 8; i += 1) {
		const rankY = BOARD_ORIGIN + i * SQUARE_SIZE + SQUARE_SIZE / 2;
		labels.push(
			`<text x="10" y="${rankY}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" font-size="11" fill="#475569">${8 - i}</text>`
		);
		const fileX = BOARD_ORIGIN + i * SQUARE_SIZE + SQUARE_SIZE / 2;
		labels.push(
			`<text x="${fileX}" y="${BOARD_ORIGIN + 8 * SQUARE_SIZE - 4 + 10}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" font-size="11" fill="#475569">${FILES[i]}</text>`
		);
	}
	return labels.join('');
}

function buildBoardSvg(
	position: ChessPosition,
	lastMove: ChessPictureInput['lastMove'],
	description: string
): string {
	const highlighted = new Set(
		[lastMove?.from, lastMove?.to].filter((sq): sq is string => Boolean(sq))
	);
	const squares: string[] = [];
	for (let r = 0; r < position.ranks.length; r += 1) {
		const rank = position.ranks[r];
		for (let c = 0; c < rank.length; c += 1) {
			const cell = rank[c];
			const x = BOARD_ORIGIN + c * SQUARE_SIZE;
			const y = BOARD_ORIGIN + r * SQUARE_SIZE;
			squares.push(renderSquare(cell, x, y, highlighted));
		}
	}
	const frame = `<rect x="${BOARD_ORIGIN}" y="${BOARD_ORIGIN}" width="${SQUARE_SIZE * 8}" height="${SQUARE_SIZE * 8}" fill="none" stroke="#64748b" stroke-width="1.5"/>`;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_SIZE} ${VIEW_SIZE + 8}" width="${VIEW_SIZE}" height="${VIEW_SIZE + 8}" role="img">`,
		`<title>${escapeXml(description)}</title>`,
		`<rect width="${VIEW_SIZE}" height="${VIEW_SIZE + 8}" rx="8" fill="#ffffff"/>`,
		...squares,
		frame,
		renderCoordinates(),
		'</svg>'
	].join('');
}

export function describeChessPosition(
	fen: string | null | undefined,
	lastMove?: ChessPictureInput['lastMove']
): string {
	const position = fen ? parseFen(fen) : undefined;
	if (!position) return 'Chess position';
	const suffix = lastMove?.san ? `, after ${lastMove.san}` : '';
	return `Chess position, ${position.turn} to move${suffix}.`;
}

/** Generates a safe static SVG data URL for a FEN position (no DOM board, no network or image APIs). */
export function chessPositionSvgDataUrl(
	fen: string | null | undefined,
	lastMove?: ChessPictureInput['lastMove']
): string | undefined {
	if (!fen) return undefined;
	const position = parseFen(fen);
	if (!position) return undefined;
	const description = describeChessPosition(fen, lastMove);
	const svg = buildBoardSvg(position, lastMove, description);
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Prefers an explicit safe static imageUrl; falls back to rendering a static SVG data URI from FEN. */
export function resolveChessPicture(input: ChessPictureInput): ChessPictureResult | undefined {
	const explicit = safeImageUrl(input.imageUrl);
	const alt = input.alt?.trim() || describeChessPosition(input.fen, input.lastMove);
	const caption = input.caption?.trim() || undefined;
	if (explicit) return { src: explicit, alt, caption };
	const generated = chessPositionSvgDataUrl(input.fen, input.lastMove);
	if (!generated) return undefined;
	return { src: generated, alt, caption };
}
