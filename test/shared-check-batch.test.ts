import { expect, it } from 'vitest';
import {
	isWorse,
	laneRows,
	notPassing,
	perPage,
	verdict
} from '../scripts/shared-checks/TestFactory/checkBatchRows';

const main = new Map(
	[
		{ id: 'ok', ok: true },
		{ id: 'red', ok: false },
		{ id: 'score', ok: false, match: 80 }
	].map((row) => [row.id, row])
);

it('counts a new failure and a lower score as worse, a failure main already has as not', () => {
	expect(isWorse({ id: 'ok', ok: false }, main)).toBe(true);
	expect(isWorse({ id: 'added', ok: false }, main)).toBe(true);
	expect(isWorse({ id: 'red', ok: false }, main)).toBe(false);
	expect(isWorse({ id: 'score', ok: false, match: 79.8 }, main)).toBe(false);
	expect(isWorse({ id: 'score', ok: false, match: 60 }, main)).toBe(true);
	expect(isWorse({ id: 'ok', ok: true }, main)).toBe(false);
});

it('reads rows from reporter lines, type errors and the engine result', () => {
	expect(laneRows('tests', '@@{"id":"a","ok":true}')).toEqual([{ id: 'a', ok: true }]);
	expect(laneRows('types', 'src/a.ts(3,7): error TS2322: No.')).toEqual([
		{ id: 'src/a.ts TS2322: No.', ok: false }
	]);
	const result = '{"rows":[{"id":"p","error":"low","match":40,"elapsedMs":5}]}';
	expect(laneRows('pictures', result)).toMatchObject([{ id: 'p', ok: false, match: 40, ms: 5 }]);
	expect(laneRows('pictures', 'building')).toEqual([]);
	expect(laneRows('tests', '@@{"id":"a"')).toEqual([expect.objectContaining({ ok: false })]);
});

it('passes only a whole run that has every result main has', () => {
	const rows = [...main.values()];
	expect(verdict({ rows, broken: [] }, main, false)).toBe('pass');
	expect(verdict({ rows, broken: [] }, main, true)).toBe('review');
	expect(verdict({ rows: rows.slice(1), broken: [] }, main, false)).toBe('review');
	expect(verdict({ rows, broken: ['pictures'] }, main, false)).toBe('review');
	expect(verdict({ rows, broken: [] }, undefined, false)).toBe('review');
	expect(verdict({ rows, broken: [], first: rows[0] }, main, false)).toBe('fail');
});

it('counts a picture without a reference apart from a real error', () => {
	const errors = ['Error: Missing prototype reference x', 'Prototype target not reached', 'boom'];
	const rows = errors.map((error, at) => ({ id: 'p' + at, error, elapsedMs: 1 }));
	const read = laneRows('pictures', JSON.stringify({ rows }));
	expect(notPassing(read)).toEqual({
		belowTarget: 1,
		noReference: 1,
		notFinished: 0,
		errors: 1,
		firstErrors: ['p2']
	});
});

it('never passes a picture that had nothing to compare with', () => {
	const rows = [
		{ id: 'a', designPassed: true, elapsedMs: 1 },
		{ id: 'b', gap: { kind: 'not-applicable' }, elapsedMs: 1 },
		{ id: 'c', elapsedMs: 1 }
	];
	const read = laneRows('pictures', JSON.stringify({ rows }));
	expect(read.map((row) => row.ok)).toEqual([true, false, false]);
	expect(notPassing(read)).toMatchObject({ noReference: 1, errors: 1 });
	expect(isWorse(read[1]!, main)).toBe(false);
	expect(isWorse({ ...read[1]!, id: 'ok' }, main)).toBe(true);
});

it('counts each page on its own, and a cut-off file is neither failed nor passed', () => {
	expect(
		perPage([
			{ id: 'page-Home-default-phone', ok: true },
			{ id: 'page-Home-empty-phone', ok: false, why: 'no-reference' },
			{ id: 'component-Pill-default-phone', ok: true }
		])
	).toEqual({ Home: { passed: 1, below90: 0, noReference: 1, errors: 0 } });
	const cut = { id: 'ok', ok: false, why: 'not-finished' as const };
	expect(isWorse(cut, main)).toBe(false);
	const rows = [cut, ...[...main.values()].slice(1)];
	const run = { rows, broken: [] as string[] };
	expect(verdict(run, main, false)).toBe('review');
	expect(run.broken[0]).toContain('not finished');
});
