import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { tooStrict } from './partEyeFixture';
import { planProofBadge, proofPage } from './partPictureFixture';
import { fixtureCheckArgv, partTesterWorkspace } from './partTesterFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The dialog page built as its design has it: tier 1 passes it, so only a look can still fail it. */
async function right(stem: string, more: string[] = []) {
	const props = { title: 'Scheduled tasks', note: '6 upcoming' };
	const argv = [...fixtureCheckArgv(out, proofPage, stem, props), ...more];
	const lines: string[] = [];
	const log = vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));
	const exit = await partTesterCheck(argv, workspace.root).finally(() => log.mockRestore());
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, report, said: lines.join('\n') };
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofBadge(workspace.root);
});
afterAll(() => workspace?.remove());
afterEach(() => {
	vi.unstubAllEnvs();
	runner.call.mockReset();
});

describe('the part check with the blind look at a passing part, in the browser', () => {
	test('a check that gives no looks passes the part and asks nobody, even in mock mode', async () => {
		vi.stubEnv('HARNESS_BUILD_MOCK_EYE', 'real');
		const { exit, report } = await right('pass-none');
		expect([exit, report.verdict, report.failures.length]).toEqual([0, 'pass', 0]);
		expect(report.eyeReview).toBeUndefined();
	}, 240_000);

	test('mock mode, a look that finds the part wrong: it fails on one eye row, printed as MOCK', async () => {
		vi.stubEnv('HARNESS_BUILD_MOCK_EYE', 'real');
		const { exit, report, said } = await right('pass-real', ['--eye-pass', '1']);
		expect(exit).toBe(1);
		expect(report.verdict).toBe('fail');
		expect(report.failures.map((row) => row.check)).toEqual(['eye']);
		expect(report.eyeReview).toMatchObject({ verdict: 'real', look: 'pass', mock: true });
		expect(said).toContain('eye review MOCK REAL (fake reviewer, no model called)');
		expect(runner.call).toHaveBeenCalledTimes(0);
	}, 240_000);

	test('mock mode, a look that finds the part right: it stays passed and says so', async () => {
		vi.stubEnv('HARNESS_BUILD_MOCK_EYE', 'too-strict');
		const { exit, report, said } = await right('pass-right', ['--eye-pass', '1']);
		expect([exit, report.verdict, report.failures.length]).toEqual([0, 'pass', 0]);
		expect(report.tolerated).toBeUndefined();
		expect(said).toContain('eye review MOCK LOOKS RIGHT (fake reviewer, no model called)');
	}, 240_000);

	test('a named reviewer is asked once through the build model runner, blind, and kept', async () => {
		const answer = {
			model: 'claude-haiku-5-5',
			costUsd: 0.01,
			data: tooStrict,
			thoughtTokens: 9000
		};
		runner.call.mockResolvedValue(answer);
		const first = await right('pass-model', ['--eye-model', 'haiku', '--eye-pass', '1']);
		expect([first.exit, first.report.verdict]).toEqual([0, 'pass']);
		expect(runner.call).toHaveBeenCalledTimes(1);
		const [, request] = runner.call.mock.calls[0];
		expect(request).toMatchObject({ model: 'claude-haiku-5-5', effort: 'max' });
		// The part is the page: its look may run 300 s (#1444), a small part's 150 s. They start
		// when this computer lets the call run, not while it waits in the queue; it waits ahead of
		// coding work, and no longer than the part check can spare.
		expect(request).toMatchObject({ limitMs: 300_000, waitTimeoutMs: 100_000 });
		expect([request.priority, request.signal]).toEqual(['agent-test', undefined]);
		expect(request.images).toHaveLength(2);
		expect(request.prompt).toContain('passed the pixel and geometry checks');
		expect(request.prompt).not.toContain('Failed rows:');
		expect(first.report.eyeReview).toMatchObject({ look: 'pass', costUsd: 0.01 });
		// How long the answer took and how much it thought are kept beside its cost.
		const took = { seconds: expect.any(Number), thoughtTokens: 9000 };
		expect(first.report.eyeReview).toMatchObject(took);
		// The same part judged again: the same pictures are not paid for twice.
		const again = await right('pass-model', ['--eye-model', 'haiku', '--eye-pass', '1']);
		expect(again.exit).toBe(0);
		expect(runner.call).toHaveBeenCalledTimes(1);
		expect(again.report.eyeReview).toMatchObject({ look: 'pass', cached: true, costUsd: 0 });
	}, 360_000);
});
