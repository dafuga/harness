import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import {
	isSameChessMove,
	nextMoveFocusIndex,
	normalizeChessMove,
	validateChessMove
} from '../../src/components/projects-sessions/hub-home/ChessBoard';
import ChessBoard from '../../src/components/projects-sessions/hub-home/ChessBoard.svelte';

// Real position after 1.Nf3 d5 2.d4 Nf6 3.c4 Bf5 (white to move).
const fenAfterBf5 = 'rn1qkb1r/ppp1pppp/5n2/3p1b2/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq - 1 4';
// Real position where white can castle kingside (1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5).
const fenCastleReady = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

describe('ChessBoard rendered contract', () => {
	test('reuses HubChessBoard as the sole renderer and shows last move, your move and suggested moves', () => {
		const html = render(ChessBoard, {
			props: {
				position: fenAfterBf5,
				lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' },
				yourMove: { from: 'b1', to: 'c3', san: 'Nc3' },
				suggestedMoves: [
					{ from: 'b1', to: 'c3', san: 'Nc3', note: 'Develop' },
					{ from: 'c4', to: 'd5', san: 'cxd5', note: 'Capture' },
					'e3'
				],
				caption: 'Dad played 3…Bf5'
			}
		}).body;

		expect(html.match(/class="chess-board"/g) ?? []).toHaveLength(1);
		expect(html.match(/class="chess-square"/g) ?? []).toHaveLength(64);
		expect(html).toContain('data-state="ready"');
		expect(html).toContain('Last move: 3…Bf5');
		expect(html).toContain('Your move: Nc3');
		expect(html).toContain('Dad played 3…Bf5');
		expect(html).toContain('role="group"');
		expect(html).toContain('aria-label="Suggested moves"');
		expect(html).toContain('data-move-san="Nc3"');
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain('data-move-san="cxd5"');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain('data-move-san="e3"');
		expect(html).toContain('Develop');
		expect(html).toContain('Capture');
	});

	test('accepts the HubChessBoard fen prop alias when position is omitted', () => {
		const html = render(ChessBoard, {
			props: {
				fen: fenAfterBf5,
				lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' }
			}
		}).body;

		expect(html.match(/class="chess-board"/g) ?? []).toHaveLength(1);
		expect(html.match(/class="chess-square"/g) ?? []).toHaveLength(64);
		expect(html).toContain('Last move: 3…Bf5');
	});
});

describe('ChessBoard unavailable states and renderer reuse', () => {
	test('shows an explicit unavailable message and never sample work when position data is missing or malformed', () => {
		for (const bad of [null, '', '   ', 'not a valid fen']) {
			const html = render(ChessBoard, {
				props: {
					position: bad,
					suggestedMoves: ['Nc3']
				}
			}).body;
			expect(html).toContain('data-state="unavailable"');
			expect(html).toContain('Chess position unavailable.');
			expect(html).not.toContain('class="chess-board"');
			expect(html).not.toContain('class="chess-square"');
			expect(html).not.toContain('data-move-san=');
		}
	});

	test('renders a custom unavailableMessage when supplied', () => {
		const html = render(ChessBoard, {
			props: {
				position: null,
				unavailableMessage: 'No active game position.'
			}
		}).body;
		expect(html).toContain('No active game position.');
		expect(html).not.toContain('class="chess-board"');
	});

	test('imports HubChessBoard directly without duplicating board square markup', () => {
		const source = readFileSync(
			resolve('src/components/projects-sessions/hub-home/ChessBoard.svelte'),
			'utf8'
		);
		expect(source).toContain("import HubChessBoard from './HubChessBoard.svelte'");
		expect(source).toContain('<HubChessBoard');
		expect(source).not.toContain('class="chess-square"');
	});
});

describe('ChessBoard legal move validation', () => {
	test('accepts legal coordinate, UCI, SAN and castling moves for the side to move', () => {
		expect(validateChessMove(fenAfterBf5, { from: 'b1', to: 'c3', san: 'Nc3' })).toMatchObject({
			legal: true,
			move: { from: 'b1', to: 'c3', san: 'Nc3' }
		});
		expect(validateChessMove(fenAfterBf5, 'e2e3')).toMatchObject({
			legal: true,
			move: { from: 'e2', to: 'e3', uci: 'e2e3' }
		});
		expect(validateChessMove(fenAfterBf5, 'cxd5')).toMatchObject({
			legal: true,
			move: { from: 'c4', to: 'd5', san: 'cxd5' }
		});
		expect(validateChessMove(fenAfterBf5, 'Nc3')).toMatchObject({
			legal: true,
			move: { from: 'b1', to: 'c3', san: 'Nc3' }
		});
		expect(validateChessMove(fenAfterBf5, 'e3')).toMatchObject({
			legal: true,
			move: { from: 'e2', to: 'e3', san: 'e3' }
		});
		expect(validateChessMove(fenCastleReady, 'O-O')).toMatchObject({
			legal: true,
			move: { from: 'e1', to: 'g1', san: 'O-O' }
		});
	});

	test('normalizes moves and compares move identity consistently', () => {
		expect(normalizeChessMove('  ')).toBeUndefined();
		expect(normalizeChessMove({ san: 'Nc3', uci: 'b1c3' })).toEqual({
			san: 'Nc3',
			uci: 'b1c3',
			from: 'b1',
			to: 'c3'
		});
		expect(
			isSameChessMove({ san: 'Nc3', from: 'b1', to: 'c3' }, { san: 'b1c3', from: 'b1', to: 'c3' })
		).toBe(true);
		expect(isSameChessMove({ san: 'e3' }, { san: 'e4' })).toBe(false);
	});
});

describe('ChessBoard rejected move validation', () => {
	test('rejects illegal moves with explicit reasons', () => {
		const wrongSide = validateChessMove(fenAfterBf5, { from: 'e7', to: 'e6', san: 'e6' });
		expect(wrongSide.legal).toBe(false);
		expect(wrongSide.reason).toContain('No white piece on e7');

		const emptyOrigin = validateChessMove(fenAfterBf5, { from: 'a3', to: 'a4', san: 'a4' });
		expect(emptyOrigin.legal).toBe(false);

		const friendlyCapture = validateChessMove(fenAfterBf5, { from: 'a1', to: 'a2', san: 'Ra2' });
		expect(friendlyCapture.legal).toBe(false);
		expect(friendlyCapture.reason).toContain('own piece');

		const blockedBishop = validateChessMove(fenAfterBf5, { from: 'f1', to: 'b5', san: 'Bb5' });
		expect(blockedBishop.legal).toBe(false);

		const illegalKnight = validateChessMove(fenAfterBf5, { from: 'b1', to: 'b3', san: 'Nb3' });
		expect(illegalKnight.legal).toBe(false);

		const impossibleSan = validateChessMove(fenAfterBf5, 'e5');
		expect(impossibleSan.legal).toBe(false);

		const flaggedIllegal = validateChessMove(fenAfterBf5, {
			from: 'b1',
			to: 'c3',
			san: 'Nc3',
			legal: false
		});
		expect(flaggedIllegal.legal).toBe(false);

		const missingFen = validateChessMove('', 'Nc3');
		expect(missingFen).toEqual({ legal: false, reason: 'Chess position unavailable.' });
	});
});

describe('ChessBoard keyboard navigation', () => {
	test('wraps arrow keys and jumps on Home and End across suggested moves', () => {
		expect(nextMoveFocusIndex(0, 'ArrowRight', 3)).toBe(1);
		expect(nextMoveFocusIndex(2, 'ArrowRight', 3)).toBe(0);
		expect(nextMoveFocusIndex(0, 'ArrowDown', 3)).toBe(1);
		expect(nextMoveFocusIndex(0, 'ArrowLeft', 3)).toBe(2);
		expect(nextMoveFocusIndex(1, 'ArrowUp', 3)).toBe(0);
		expect(nextMoveFocusIndex(2, 'Home', 3)).toBe(0);
		expect(nextMoveFocusIndex(0, 'End', 3)).toBe(2);
		expect(nextMoveFocusIndex(0, 'Enter', 3)).toBeUndefined();
		expect(nextMoveFocusIndex(0, 'ArrowRight', 0)).toBeUndefined();
	});
});
