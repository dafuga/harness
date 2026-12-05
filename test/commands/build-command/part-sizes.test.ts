import { describe, expect, test } from 'vitest';
import { isVisualRow } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeKinds';
import {
	bothThemes,
	sizesLine,
	sizeVerdicts
} from '../../../src/commands/development-tooling/build-command/part-tester/partThemes';
import type {
	PartJudgeInput,
	PartReport,
	RowFailure
} from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

const facts = (width: number, height: number) => ({ width, height, rows: [], absent: [] });
const rows = { part: 'Done card', rows: [], tablet: facts(834, 1194), phone: facts(390, 844) };
const input = (extra: object = {}) =>
	({
		...{ kind: 'section', rows, viewport: { width: 1440, height: 900 } },
		...extra
	}) as unknown as PartJudgeInput;
const failed = (check: RowFailure['check'], more: Partial<RowFailure> = {}): RowFailure => ({
	...{ row: 'e3', check, viewport: '1440x900', expected: 'x', seen: 'y' },
	...more
});
const report = (failures: RowFailure[] = []): PartReport => ({
	...{ part: 'Done card', kind: 'section', target: 'a.svelte', rows: 2 },
	...{ verdict: failures.length ? 'fail' : 'pass', failures, notes: [], screenshots: [] }
});
const said = (list: ReturnType<typeof sizeVerdicts>) =>
	list.map(({ theme, size, verdict }) => `${theme} ${size} ${verdict}`);

describe('the verdict of each size in each theme', () => {
	test('a failure counts against its own size, and the sizes line says all six', () => {
		const asked = { light: input(), dark: input(), why: {} };
		const light = report([failed('style', { size: 'tablet' })]);
		const dark = report([failed('picture')]);
		const sizes = sizeVerdicts(asked, light, dark);
		expect(said(sizes)).toEqual([
			...['light desktop pass', 'light tablet fail', 'light phone pass'],
			...['dark desktop fail', 'dark tablet pass', 'dark phone pass']
		]);
		expect(sizesLine({ sizes })).toEqual([
			'Sizes — light: desktop pass, tablet fail (1), phone pass; dark: desktop fail (1), tablet pass, phone pass'
		]);
	});

	test('what the build fixed no facts for is not judged, and says why', () => {
		const bare = { part: 'Done card', rows: [] };
		const why = { tablet: 'the approved design has no tablet artboard', dark: 'no dark theme' };
		const sizes = sizeVerdicts({ light: input({ rows: bare }), why }, report());
		expect(sizes.map((one) => [one.verdict, one.why])).toEqual([
			['pass', undefined],
			['not judged', why.tablet],
			['not judged', 'only sideways scrolling is checked: no phone artboard was read'],
			...Array(3).fill(['not judged', 'no dark theme'])
		]);
	});

	test('a part only the phone artboard draws is judged at the phone size, its own', () => {
		const only = { part: 'Tabs', rows: [], view: { width: 390, height: 844 } };
		const sizes = sizeVerdicts(
			{ light: input({ rows: only, kind: 'component' }), why: {} },
			report()
		);
		expect(said(sizes).slice(0, 3)).toEqual([
			...['light desktop not judged', 'light tablet not judged', 'light phone pass']
		]);
	});

	test('a component is judged at its design size; a render that failed fails every size', () => {
		const alone = sizeVerdicts({ light: input({ kind: 'component' }), why: {} }, report());
		expect(said(alone).slice(0, 3)).toEqual([
			...['light desktop pass', 'light tablet not judged', 'light phone not judged']
		]);
		const broken = sizeVerdicts({ light: input(), why: {} }, report([failed('render')]));
		expect(said(broken).slice(0, 3)).toEqual([
			...['light desktop fail', 'light tablet fail', 'light phone fail']
		]);
		const sourced = sizeVerdicts({ light: input(), why: {} }, report([failed('compose')]));
		expect(said(sourced).slice(0, 3)).toEqual([
			...['light desktop pass', 'light tablet pass', 'light phone pass']
		]);
	});
});

describe('both themes as one verdict', () => {
	test('the part passes only when both themes do, its dark rows marked and its costs added', () => {
		const eye = (costUsd: number, reason: string) => ({
			verdict: 'too-strict' as const,
			reason,
			model: 'm',
			effort: 'high',
			key: reason,
			costUsd
		});
		const light = { ...report(), eyeReview: eye(0.01, 'fine') };
		const dark = { ...report([failed('picture')]), eyeReview: eye(0.02, 'the card is white') };
		dark.notes.push('not judged here');
		const both = bothThemes(light, dark);
		expect(both.verdict).toBe('fail');
		expect(both.failures).toMatchObject([{ check: 'picture', theme: 'dark' }]);
		expect(both.eyeReview).toMatchObject({ reason: 'In the dark theme: the card is white' });
		expect(both.eyeReview!.costUsd).toBeCloseTo(0.03);
		expect(both.notes).toEqual(['dark: not judged here']);
		expect(bothThemes(light, report()).verdict).toBe('pass');
		expect(bothThemes(light)).toBe(light);
	});

	test('a later eye review excuses no dark row and no tablet row: no pair holds them', () => {
		expect(isVisualRow(failed('picture'))).toBe(true);
		expect(isVisualRow(failed('picture', { theme: 'dark' }))).toBe(false);
		expect(isVisualRow(failed('order', { size: 'tablet' }))).toBe(false);
		expect(isVisualRow(failed('order', { size: 'phone' }))).toBe(true);
	});
});
