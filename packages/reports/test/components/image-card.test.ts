import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import ImageCard from '../../src/components/projects-sessions/hub-home/ImageCard.svelte';
import {
	chessPositionSvgDataUrl,
	resolveChessPicture
} from '../../src/components/projects-sessions/hub-home/hubChessImage';
import { safeImageUrl } from '../../src/components/projects-sessions/hub-home/imageCardUrl';

const fenAfterBf5 = 'rn1qkb1r/ppp1pppp/5n2/3p1b2/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq - 3 4';

describe('safeImageUrl', () => {
	test('accepts https, safe relative paths, and safe data:image URIs', () => {
		expect(safeImageUrl('https://example.com/board.png')).toBe('https://example.com/board.png');
		expect(safeImageUrl('/images/chess.png')).toBe('/images/chess.png');
		expect(safeImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
			'data:image/png;base64,iVBORw0KGgo='
		);
		const svg = chessPositionSvgDataUrl(fenAfterBf5);
		expect(svg).toBeTruthy();
		expect(safeImageUrl(svg)).toBe(svg);
	});

	test('rejects insecure, credentialed, malformed, and script-bearing URIs', () => {
		expect(safeImageUrl('http://example.com/board.png')).toBeUndefined();
		expect(safeImageUrl('https://user:pass@example.com/board.png')).toBeUndefined();
		expect(safeImageUrl('javascript:alert(1)')).toBeUndefined();
		expect(safeImageUrl('//evil.example/a.png')).toBeUndefined();
		expect(safeImageUrl('/bad\\path.png')).toBeUndefined();
		expect(
			safeImageUrl(
				'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3Cscript%3Ealert(1)%3C/script%3E%3C/svg%3E'
			)
		).toBeUndefined();
		expect(safeImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeUndefined();
		expect(safeImageUrl('')).toBeUndefined();
		expect(safeImageUrl(undefined)).toBeUndefined();
	});
});

describe('resolveChessPicture', () => {
	test('prefers an explicit safe imageUrl over FEN rendering', () => {
		const pic = resolveChessPicture({
			imageUrl: 'https://example.com/daily-chess.png',
			fen: fenAfterBf5,
			caption: 'Daily chess'
		});
		expect(pic).toEqual({
			src: 'https://example.com/daily-chess.png',
			alt: 'Chess position, white to move.',
			caption: 'Daily chess'
		});
	});

	test('falls back to a static SVG data URI when imageUrl is absent or unsafe', () => {
		const pic = resolveChessPicture({
			imageUrl: 'http://insecure.example/x.png',
			fen: fenAfterBf5,
			lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' }
		});
		expect(pic?.src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
		expect(pic?.alt).toBe('Chess position, white to move, after 3…Bf5.');
	});

	test('returns undefined when neither imageUrl nor FEN is valid', () => {
		expect(
			resolveChessPicture({ imageUrl: 'javascript:alert(1)', fen: 'not a fen' })
		).toBeUndefined();
	});
});

describe('ImageCard markup', () => {
	test('renders one static image with caption and lightbox trigger', () => {
		const svg = chessPositionSvgDataUrl(fenAfterBf5) ?? '';
		const html = render(ImageCard, {
			props: {
				src: svg,
				alt: 'Chess position after 3…Bf5',
				title: 'Current position',
				caption: 'Dad played 3…Bf5'
			}
		}).body;
		expect(html).toContain('data-part="ImageCard"');
		expect(html).toContain('data-state="ready"');
		expect(html).toContain('data-layout="single"');
		expect(html).toContain('Current position');
		expect(html).toContain('Dad played 3…Bf5');
		expect(html).toContain('aria-label="Open image: Chess position after 3…Bf5"');
		expect(html).toContain('<img');
		expect(html).not.toContain('chess-square');
		expect(html).not.toContain('data-move-san');
	});

	test('renders a deduplicated list of images when given multiple valid items', () => {
		const html = render(ImageCard, {
			props: {
				title: 'Screenshots',
				layout: 'list',
				images: [
					{ src: 'https://example.com/a.png', alt: 'First', label: 'Board 1' },
					{ src: 'https://example.com/a.png', alt: 'Duplicate', label: 'Dup' },
					{ src: 'http://insecure.example/bad.png', alt: 'Blocked' },
					{ src: 'https://example.com/b.png', alt: 'Second', label: 'Board 2' }
				]
			}
		}).body;
		expect(html).toContain('data-layout="list"');
		expect(html).toContain('Board 1');
		expect(html).toContain('Board 2');
		expect(html).not.toContain('Duplicate');
		expect(html).not.toContain('Blocked');
		expect(html.match(/<img/g)).toHaveLength(2);
	});

	test('shows unavailable state when image is missing or fails validation', () => {
		const html = render(ImageCard, {
			props: {
				src: 'javascript:alert(1)',
				unavailableMessage: 'Chess position unavailable.'
			}
		}).body;
		expect(html).toContain('data-state="unavailable"');
		expect(html).toContain('Chess position unavailable.');
		expect(html).not.toContain('<img');
	});
});
