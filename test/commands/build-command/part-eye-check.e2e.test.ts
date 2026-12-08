import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { runCommand } from '../../support/cli';
import { tooStrict } from './partEyeFixture';
import { planProofBadge, proofBadge, proofPage, proofStem } from './partPictureFixture';
import { fixtureCheckArgv, partTesterWorkspace } from './partTesterFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** One fixture part checked with the props it is built from, and what the check printed. */
async function checked(part: string[], stem: string, props: object, more: string[] = []) {
	const argv = [...fixtureCheckArgv(out, part, stem, props), ...more];
	const lines: string[] = [];
	const log = vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));
	const exit = await partTesterCheck(argv, workspace.root).finally(() => log.mockRestore());
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, report, said: lines.join('\n') };
}

/** The dialog page built in another colour than its design: tier 1 fails it on its picture. */
const dim = (stem: string, more: string[] = []) =>
	checked(proofPage, stem, { title: 'Scheduled tasks', note: '6 upcoming', wrong: 'dim' }, more);

/** The fake runner stops a review at the limit it was given, and words it as the real one does. */
const cutAtItsLimit = (got: string) => (_cwd: string, request: { limitMs: number }) =>
	Promise.reject(
		new Error(`Claude ran past the call limit (${request.limitMs / 1000} s): ${got}.`)
	);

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

describe('the part check with the eye review tier, in the browser', () => {
	test('a check that names no reviewer is tier 1 alone: it fails and asks nobody', async () => {
		const { exit, report, said } = await dim('eye-none');
		expect(exit).toBe(1);
		expect(report.failures.length).toBeGreaterThan(0);
		expect(report.failures.every((row) => row.check === 'picture')).toBe(true);
		expect(report.eyeReview).toBeUndefined();
		expect(said).not.toContain('eye review');
		expect(runner.call).toHaveBeenCalledTimes(0);
	}, 240_000);

	test('mock mode, too strict: the check passes and prints the tolerated rows as MOCK', async () => {
		vi.stubEnv('HARNESS_BUILD_MOCK_EYE', 'too-strict');
		const { exit, report, said } = await dim('eye-strict');
		expect(exit).toBe(0);
		expect(report).toMatchObject({ verdict: 'pass', failures: [] });
		expect(report.tolerated?.length).toBeGreaterThan(0);
		expect(report.eyeReview).toMatchObject({ verdict: 'too-strict', mock: true });
		expect(said).toMatch(/^PART TESTER PASS: Proof page \(\d+ rows\), \d+ tier-1 rows? tolerated/);
		expect(said).toContain('note: PASS, tolerated by eye review: artboard-0.png [picture 800x600]');
		expect(said).toContain('eye review MOCK TOO STRICT (fake reviewer, no model called)');
		expect(runner.call).toHaveBeenCalledTimes(0);
	}, 240_000);

	test('mock mode, real: the fail stays, with the reviewer’s reason before the last line', async () => {
		vi.stubEnv('HARNESS_BUILD_MOCK_EYE', 'real');
		const { exit, report, said } = await dim('eye-real');
		expect(exit).toBe(1);
		expect(report.verdict).toBe('fail');
		expect(report.tolerated).toBeUndefined();
		expect(said.split('\n').at(-2)).toMatch(/^eye review MOCK REAL \(fake reviewer/);
		expect(runner.call).toHaveBeenCalledTimes(0);
	}, 240_000);

	test('a named reviewer is asked through the build model runner, once, and its answer kept', async () => {
		runner.call.mockResolvedValue({ model: 'claude-sonnet-5-5', costUsd: 0.02, data: tooStrict });
		const first = await dim('eye-model', ['--eye-model', 'sonnet']);
		expect(first.exit).toBe(0);
		expect(runner.call).toHaveBeenCalledTimes(1);
		const [cwd, request] = runner.call.mock.calls[0];
		expect(cwd).toBe(workspace.root);
		expect(request).toMatchObject({ model: 'claude-sonnet-5-5', effort: 'high' });
		expect(request.images).toHaveLength(2);
		expect(first.report.eyeReview).toMatchObject({ model: 'claude-sonnet-5-5', costUsd: 0.02 });
		expect(first.said).toContain(`eye review TOO STRICT (claude-sonnet-5-5 high): `);
		// The same part judged again: the same pictures and rows are not paid for twice.
		const again = await dim('eye-model', ['--eye-model', 'sonnet']);
		expect(again.exit).toBe(0);
		expect(runner.call).toHaveBeenCalledTimes(1);
		expect(again.report.eyeReview).toMatchObject({ cached: true, costUsd: 0 });
	}, 360_000);
});

describe('how long a review may run inside the part check, in the browser', () => {
	test('the page’s review may run 300 s and a small part’s 150 s: the note names the limit', async () => {
		// Build 9 of HubWorkDialog, dcnuc3, 8 Dec (#1444): the page's review was cut at 150 s, 32,300
		// tokens into a thought at its usual 215 tokens a second. By hand the same review has 300 s.
		const got = 'it was still thinking, about 32300 tokens in, and tokens were still arriving';
		runner.call.mockImplementation(cutAtItsLimit(got));
		const page = await dim('eye-page-limit', ['--eye-model', 'haiku']);
		expect(runner.call.mock.calls[0][1]).toMatchObject({
			limitMs: 300_000,
			waitTimeoutMs: 100_000
		});
		expect(page.exit).toBe(1);
		expect(page.said).toContain(
			`note: eye review did not run: the reviewer gave no answer within 300 s of starting: ${got}; the tier-1 fail stands.`
		);
		// A small part's review answers in 43 to 56 s: it keeps the limit it had.
		const props = { count: '6', wrong: 'dark' };
		const badge = await checked(proofBadge, proofStem, props, ['--eye-model', 'haiku']);
		expect(runner.call.mock.calls[1][1]).toMatchObject({
			limitMs: 150_000,
			waitTimeoutMs: 100_000
		});
		expect(badge.exit).toBe(1);
		expect(badge.said).toContain(`the reviewer gave no answer within 150 s of starting: ${got}; `);
	}, 360_000);
});

/** How many descriptors a review opens before its first model request: each reuses other numbers. */
const openedFirst = [0, 1, 2, 3, 12];

describe('a review after the tester closed its browser, in the runtime a build uses', () => {
	// dcnuc3, 8 Dec, build 9khwzhp8h7: three of four reviews gave no answer in 150 s. The relay
	// passed 2,470 and 2,627 bytes on, then stopped: its poll descriptor had been closed, with one
	// of the reviewer's pipes, when the closed Chromium was collected a few seconds into the call.
	test.each(openedFirst)(
		'the model stream arrives whole and nothing it opened is closed (%i opened first)',
		async (count) => {
			const probe = join(import.meta.dirname, 'partBrowserCloseProbe.ts');
			const ran = await runCommand(['bun', probe, String(count)], process.cwd());
			expect(JSON.parse(ran.stdout.trim().split('\n').at(-1) ?? '{}')).toEqual({
				stream: 'every byte, in order',
				usageCounted: 'next request refused',
				descriptorsStillOpen: `${count} of ${count}`
			});
		},
		60_000
	);
});
