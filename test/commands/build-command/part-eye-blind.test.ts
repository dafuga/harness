import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { rejudgeBundles } from '../../../src/commands/development-tooling/build-command/eyeRejudge';
import { runEyeRejudge } from '../../../src/commands/development-tooling/build-command/eyeRejudgeCommand';
import { eyeReviewerFrom } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import type { RowFailure } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, pictured, real, scripted, strictRows, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const phone = '390x1100';
const onPhone = (check: RowFailure['check'], row = 'e7'): RowFailure => ({
	...failed(check, row),
	viewport: phone
});
/** The renders a desktop part is judged from: its desktop example and the phone size. */
const shots = [
	'main-0.example-1440x960.png',
	'main-0.phone-390x1100.png',
	'main-0.built-40x20.png'
];

/** A tier-1 fail with its pair and its renders, judged by a reviewer with one scripted reply. */
const judged = (rows: RowFailure[], screenshots: string[], reply: unknown = tooStrict) =>
	withTempDir('part-eye-blind-', async (folder) => {
		const report = await pictured(folder, { ...tierOne(rows), screenshots });
		const { reviewer, calls } = scripted(reply);
		const outcome = await eyeTier(report, { reviewer: () => reviewer });
		return { report, outcome, calls };
	});

describe('rows the pictures cannot show', () => {
	test('a row measured at the phone size of a desktop part is never excused: no reviewer', async () => {
		const rows = [...strictRows(), onPhone('order')];
		const { report, outcome, calls } = await judged(rows, shots);
		expect([outcome, calls.length]).toEqual(['unexcused', 0]);
		expect(report).toMatchObject({ verdict: 'fail', failures: rows, notes: [] });
		expect(report.tolerated).toBeUndefined();
	});

	test('phone rows alone are not excused either: the desktop render says the pair is wider', async () => {
		const { outcome, calls } = await judged([onPhone('phone'), onPhone('beside')], shots);
		expect([outcome, calls.length]).toEqual(['unexcused', 0]);
	});

	test('desktop rows of the same part are reviewed', async () => {
		const { report, outcome, calls } = await judged(strictRows(), shots);
		expect([outcome, calls.length, report.verdict]).toEqual(['too-strict', 1, 'pass']);
	});

	test('a part designed at phone size is pictured there: its rows are reviewed', async () => {
		const rows = [{ ...onPhone('look'), viewport: '390x844' }, onPhone('picture', 'layout-1.png')];
		const narrow = ['layout-1.example-390x844.png', 'layout-1.swap-390x844.png'];
		const { report, outcome, calls } = await judged(rows, narrow);
		expect([outcome, calls.length]).toEqual(['too-strict', 1]);
		expect(report).toMatchObject({ verdict: 'pass', failures: [], tolerated: rows });
	});
});

describe('a reviewer that is shown the rows', () => {
	const live = (ask: { rows?: boolean }, data: unknown) =>
		withTempDir('part-eye-rows-', async (folder) => {
			runner.call.mockReset();
			runner.call.mockResolvedValue({ model: 'claude-sonnet-5-5', costUsd: 0.01, data });
			const report = await pictured(folder, tierOne());
			const reviewer = () => eyeReviewerFrom({ model: 'sonnet', ...ask }, {}, folder);
			const outcome = await eyeTier(report, { reviewer });
			return { report, outcome, prompt: runner.call.mock.calls[0]?.[1].prompt as string };
		});

	test('the option puts the numbered rows in the prompt, and its answer narrows the fail', async () => {
		const { report, outcome, prompt } = await live({ rows: true }, real(2));
		expect(outcome).toBe('real');
		expect(prompt).toContain('1. [look 1440x960] e212');
		expect(report.failures).toEqual([strictRows()[1]]);
		expect(report.eyeReview).toMatchObject({ rows: true, verdict: 'real' });
	});

	test('without it the review is blind and the report says nothing of rows', async () => {
		const { report, prompt } = await live({}, real(2));
		expect(prompt).not.toContain('e212');
		expect(report.failures).toEqual(strictRows());
		expect(report.eyeReview?.rows).toBeUndefined();
	});

	test('a row number that was not shown is no sound answer: the fail stands', async () => {
		const { report, outcome } = await live({ rows: true }, real(3));
		expect(outcome).toBe('not-run');
		expect(report.failures).toEqual(strictRows());
	});
});

describe('a re-judge of rows the pictures cannot show', () => {
	const bundle = async (root: string, rows: RowFailure[]) => {
		const folder = join(root, 'page/main-0');
		await mkdir(folder, { recursive: true });
		await writeFile(join(folder, 'design.png'), syntheticPng(42, 21));
		await writeFile(join(folder, 'built.png'), syntheticPng(40, 20));
		const report = { ...tierOne(rows), part: 'Tasks list', screenshots: shots };
		await writeFile(join(folder, 'verdict.json'), JSON.stringify(report));
		return folder;
	};

	test('the bundle is not reviewable, and the reason names the rows and their size', () =>
		withTempDir('eye-rejudge-phone-', async (root) => {
			const folder = await bundle(root, [...strictRows(), onPhone('order'), onPhone('order')]);
			const { reviewer, calls } = scripted(tooStrict);
			const [row] = await rejudgeBundles([folder], { reviewer: () => reviewer });
			expect(calls).toHaveLength(0);
			expect(row.outcome).toBe('not-reviewable');
			expect(row.reason).toBe(
				'2 order rows at 390x1100 are not in the desktop pictures, and the bundle has no phone pictures (phone-design.png, phone-built.png) to judge them by'
			);
		}));

	test('the command shows the rows to the model only with --rows', () =>
		withTempDir('eye-rejudge-rows-', async (root) => {
			const folder = await bundle(root, strictRows());
			runner.call.mockReset();
			runner.call.mockResolvedValue({ model: 'claude-sonnet-5-5', costUsd: 0.01, data: tooStrict });
			const place = { env: {}, cwd: root };
			await runEyeRejudge([folder], { out: join(root, 'blind') }, place);
			await runEyeRejudge([folder], { out: join(root, 'rows'), rows: true }, place);
			expect(runner.call).toHaveBeenCalledTimes(2);
			const [blind, shown] = runner.call.mock.calls.map((call) => call[1].prompt as string);
			expect(blind).not.toContain('e212');
			expect(shown).toContain('1. [look 1440x960] e212');
		}));
});
