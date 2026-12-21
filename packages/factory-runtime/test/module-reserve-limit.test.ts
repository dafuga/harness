import { describe, expect, it } from 'vitest';
import { reserveLimit } from '../src/workflows/factory-line/modules/reserveLimit';

const day = reserveLimit({ defaultLimit: 300, maxLimit: 3600, maxPerUse: 120 });

describe('reserve-limit', () => {
	it('defaults only an absent limit', () => {
		expect([undefined, 1, 3600].map(day.limit)).toEqual([300, 1, 3600]);
		expect([null, 0, 3601, 1.5, Number.NaN].map(day.limit)).toEqual(Array(5).fill(null));
	});
	it('accepts a whole amount within one use', () => {
		expect([1, 120].every(day.amount)).toBe(true);
		expect([0, 121, 1.5].some(day.amount)).toBe(false);
	});
	it('holds only what the store really reserved', () => {
		expect(day.held({ allowed: true, used: 60 }, 60, 300)).toBe(true);
		for (const quota of [
			{ allowed: false, used: 60 },
			{ allowed: true, used: 59 },
			{ allowed: true, used: 301 }
		])
			expect(day.held(quota, 60, 300)).toBe(false);
	});
	it('settles, keeps the hold or refuses after the outside action', () => {
		expect(day.settle(120, 30.2)).toEqual({ kind: 'settle', spent: 31, unused: 89 });
		expect(day.settle(30, 30)).toEqual({ kind: 'settle', spent: 30, unused: 0 });
		expect(day.settle(30, 31).kind).toBe('over-hold');
		expect(day.settle(120, 121).kind).toBe('over-use');
		for (const actual of [undefined, 0, -1, Number.NaN, Infinity])
			expect(day.settle(30, actual).kind).toBe('unknown-amount');
	});
	it('refuses bad settings', () => {
		const bad = { defaultLimit: 10, maxLimit: 5, maxPerUse: 1 };
		expect(() => reserveLimit(bad)).toThrow('Invalid reserve-limit settings');
	});
});
