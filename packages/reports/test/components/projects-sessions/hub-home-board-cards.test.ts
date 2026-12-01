import { expect, test } from 'vitest';
import { boardCardWindow } from '../../../src/components/projects-sessions/hub-home/boardCardWindow';

const offsets = Array.from({ length: 1203 }, (_, index) => index * 124);

test('a large column windows the viewport with room on both sides', () => {
	expect(boardCardWindow(offsets, 0, 435)).toEqual({ start: 0, end: 7 });
	expect(boardCardWindow(offsets, 62_000, 435)).toEqual({ start: 497, end: 507 });
	expect(boardCardWindow(offsets, offsets.at(-1)! - 435, 435)).toEqual({
		start: 1195,
		end: 1202
	});
});

test('the last card remains reachable after the page scrolls beyond its column', () => {
	expect(boardCardWindow([0, 100, 210, 345], 900, 0)).toEqual({ start: 2, end: 3 });
});
