import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Command } from 'commander';
import { describe, expect, test, vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { buildGuide } from '../../../src/guides/development-tooling/build';
import { rejudgeBundles } from '../../../src/commands/development-tooling/build-command/eyeRejudge';
import { runEyeRejudge } from '../../../src/commands/development-tooling/build-command/eyeRejudgeCommand';
import { flipSheet } from '../../../src/commands/development-tooling/build-command/eyeRejudgeSheet';
import {
	rejudgeTable,
	rejudgeTotals
} from '../../../src/commands/development-tooling/build-command/eyeRejudgeTable';
import type { EyeReviewer } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, real, strictRows, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const header = [
	failed('example', 'e36'),
	failed('style', 'e37'),
	failed('picture', 'layout-2.png')
];
const stored: Record<string, { report?: PartReport; built?: boolean }> = {
	'rx2/shared-5': { report: tierOne() },
	'5pd/layout-2': { report: { ...tierOne(header), part: 'Page header', kind: 'layout' } },
	'fdw/main-1': { report: { ...tierOne([failed('picture'), failed('swap')]), part: 'Card' } },
	'gone/main-2': { report: { ...tierOne(), part: 'No picture' }, built: false },
	'ok/main-3': { report: { ...tierOne([]), part: 'Passed' } },
	'bad/main-4': {}
};

/** Evidence bundles as a failed build leaves them: both pictures and the stored verdict. */
async function bundles(root: string) {
	for (const [name, { report, built = true }] of Object.entries(stored)) {
		const folder = join(root, name);
		await mkdir(folder, { recursive: true });
		await writeFile(join(folder, 'design.png'), syntheticPng(42, 21));
		if (built) await writeFile(join(folder, 'built.png'), syntheticPng(40, 20));
		// The stored verdict names pictures of the computer that built it: they are gone here.
		const gone = { crop: '/gone/design.png', built: '/gone/built.png' };
		if (report)
			await writeFile(join(folder, 'verdict.json'), JSON.stringify({ ...report, picture: gone }));
		if (name === 'rx2/shared-5')
			await writeFile(join(folder, 'failure.json'), JSON.stringify({ item: 'rx2vpcbn5r' }));
	}
	return Object.keys(stored).map((name) => join(root, name));
}

/** A fake reviewer that holds a missing text real and everything else too strict. */
function byRows() {
	const seen: string[][] = [];
	const reviewer: EyeReviewer = {
		...{ model: 'claude-sonnet-5-5', effort: 'high', rows: true },
		review: async ({ rows }) => {
			seen.push(rows.map((row) => row.check));
			const missing = rows.some((row) => row.check === 'example');
			return { data: missing ? real(1, 3) : tooStrict, costUsd: 0.025 };
		}
	};
	return { reviewer, seen };
}

const rejudged = () =>
	withTempDir('eye-rejudge-', async (root) => {
		const { reviewer, seen } = byRows();
		const rows = await rejudgeBundles(await bundles(root), { reviewer: () => reviewer });
		return { rows, seen, sheet: await flipSheet(rows) };
	});

describe('re-judging stored tier-1 fails by eye', () => {
	test('only reviewable bundles reach the reviewer, with the bundle’s own pictures', async () => {
		const { rows, seen } = await rejudged();
		expect(seen).toEqual([
			['look', 'picture'],
			['example', 'style', 'picture']
		]);
		expect(rows.map((row) => [row.name, row.part, row.outcome])).toEqual([
			['rx2/shared-5', 'Touch ID confirm button', 'too-strict'],
			['5pd/layout-2', 'Page header', 'real'],
			['fdw/main-1', 'Card', 'not-reviewable'],
			['gone/main-2', 'No picture', 'not-reviewable'],
			['ok/main-3', 'Passed', 'not-reviewable'],
			['bad/main-4', 'main-4', 'not-reviewable']
		]);
		expect(rows[0]).toMatchObject({ item: 'rx2vpcbn5r', tolerated: strictRows(), real: [] });
		expect(rows[0].review).toMatchObject({ verdict: 'too-strict', costUsd: 0.025 });
		expect(rows[1]).toMatchObject({ real: [header[0], header[2]], tolerated: [header[1]] });
		expect(rows[2].reason).toBe('1 swap row can never be excused by eye');
		expect(rows[3].reason).toContain('no picture pair');
		expect(rows[4].reason).toBe('tier 1 passed: nothing to review');
		expect(rows[5].reason).toContain('verdict.json');
	});
});

describe('what a re-judge prints and draws', () => {
	test('the table gives each part its tier-1 rows by kind, the verdict and the reason', async () => {
		const table = rejudgeTable((await rejudged()).rows).split('\n');
		expect(table.slice(0, 5)).toEqual([
			'| Part | Tier-1 rows | Eye review | Reason |',
			'| --- | --- | --- | --- |',
			`| Touch ID confirm button (rx2/shared-5) | 1 look, 1 picture | TOO STRICT: flips to PASS | ${tooStrict.reason} |`,
			`| Page header (5pd/layout-2) | 1 example, 1 style, 1 picture | REAL: stays FAIL | ${real().reason} |`,
			'| Card (fdw/main-1) | 1 picture, 1 swap | not reviewable | 1 swap row can never be excused by eye |'
		]);
		expect(table).toHaveLength(8);
		expect(table[6]).toMatch(
			/^\| Passed \(ok\/main-3\) \| none \| not reviewable \| tier 1 passed/
		);
	});

	test('the totals count what stays, what flips and what could not be reviewed', async () => {
		const { rows } = await rejudged();
		expect(rejudgeTotals(rows)).toEqual({
			...{ parts: 6, real: 1, tooStrict: 1, notReviewable: 4 },
			...{ paid: 2, costUsd: 0.05 }
		});
	});

	test('the flip sheet shows design beside built, with the reason, for every flip only', async () => {
		const { sheet } = await rejudged();
		expect(sheet).toContain('<h2>Touch ID confirm button</h2>');
		expect(sheet).toContain(tooStrict.reason);
		expect(sheet).toContain('1 look, 1 picture');
		expect(sheet.match(/<img src="data:image\/png;base64,/g)).toHaveLength(2);
		expect(sheet).toContain('width="42" height="21"');
		expect(sheet).toContain('width="40" height="20"');
		expect(sheet).not.toContain('Page header');
		expect(sheet).not.toContain('Card');
	});
});

/** The command on the first three bundles, in mock mode by its option or by the switch. */
const run = (mock: string | boolean, env: Record<string, string> = {}) =>
	withTempDir('eye-rejudge-run-', async (root) => {
		const out = join(root, 'out');
		const folders = (await bundles(root)).slice(0, 3);
		const said = await runEyeRejudge(folders, { mock, out }, { env, cwd: root });
		const results = JSON.parse(await readFile(join(out, 'results.json'), 'utf8'));
		return { said, results, sheet: await readFile(join(out, 'flips.html'), 'utf8'), out };
	});

describe('the re-judge command in mock mode', () => {
	test('mock mode re-judges with the fake: results, table, totals and sheet, no model call', async () => {
		runner.call.mockReset();
		const { said, results, sheet, out } = await run('too-strict');
		expect(runner.call).toHaveBeenCalledTimes(0);
		expect(said).toContain(
			'| Page header (5pd/layout-2) | 1 example, 1 style, 1 picture | MOCK TOO STRICT: flips to PASS |'
		);
		expect(said).toContain(
			'3 parts: 0 stay FAIL (real), 2 flip to PASS (too strict), 1 not reviewable.'
		);
		expect(said).toContain('Reviewer: MOCK (fake reviewer, no model called).');
		expect(said).toContain(`Results: ${join(out, 'results.json')}`);
		expect(said).toContain(`Flip sheet: ${join(out, 'flips.html')}`);
		expect(results.totals).toMatchObject({ parts: 3, real: 0, tooStrict: 2, notReviewable: 1 });
		expect(results.reviewer).toMatchObject({ mock: true });
		expect(results.rows.map((row: { outcome: string }) => row.outcome)).toEqual([
			...['too-strict', 'too-strict', 'not-reviewable']
		]);
		expect(sheet).toContain('<h2>Page header</h2>');
	});

	test('the switch alone turns mock mode on, and its fake keeps every fail by default', async () => {
		runner.call.mockReset();
		const { said, results } = await run(false, { HARNESS_BUILD_MOCK_EYE: '1' });
		expect(runner.call).toHaveBeenCalledTimes(0);
		expect(said).toContain('MOCK REAL: stays FAIL');
		expect(results.totals).toMatchObject({ real: 2, tooStrict: 0, notReviewable: 1 });
	});
});

describe('the re-judge command', () => {
	test('a run stops paying at its budget: what is left is not reviewable', () =>
		withTempDir('eye-rejudge-budget-', async (root) => {
			runner.call.mockReset();
			runner.call.mockResolvedValue({ model: 'claude-sonnet-5-5', costUsd: 0.3, data: tooStrict });
			const folders = (await bundles(root)).slice(0, 2);
			const options = { out: join(root, 'out'), budgetUsd: '0.25' };
			const said = await runEyeRejudge(folders, options, { env: {}, cwd: root });
			expect(runner.call).toHaveBeenCalledTimes(1);
			expect(said).toContain('1 flips to PASS (too strict), 1 not reviewable.');
			expect(said).toContain('the review budget of USD 0.25 is used up');
			expect(said).toContain('Reviewer: claude-sonnet-5-5 high; 1 review paid, USD 0.3000.');
		}));

	test('it is a build action, and a build can choose the reviewer of its part checks', () => {
		const program = new Command();
		new BuildCommand().register(program);
		const build = program.commands.find((command) => command.name() === 'build')!;
		const named = (name: string) => build.commands.find((command) => command.name() === name)!;
		expect(named('eye-review').options.map((option) => option.long)).toEqual([
			...['--out', '--cache', '--model', '--disputed', '--rows', '--budget-usd', '--mock']
		]);
		expect(named('page').options.map((option) => option.long)).toContain('--eye-model');
		const guide = [...buildGuide.steps, ...buildGuide.rules, ...buildGuide.exampleCommands];
		for (const word of ['--eye-model', 'harness build eye-review', 'HARNESS_BUILD_MOCK_EYE'])
			expect(guide.join('\n')).toContain(word);
	});

	test('no bundle folder is refused', async () => {
		await expect(runEyeRejudge([], {}, { env: {}, cwd: '/repo' })).rejects.toThrow(
			/at least one evidence bundle folder/
		);
	});
});
