import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { eyeReviewerFrom } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import { driftSeen } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureBoard';
import { unpicturedSeen } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import type { RowFailure } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { failed, pictured, scripted, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const note = (why: string) => `eye review did not run: ${why}; the tier-1 fail stands.`;
const picture = (seen: string): RowFailure => ({ ...failed('picture', 'main-8.png'), seen });

/** A tier-1 fail the tester left without a picture pair, as the eye tier notes it. */
async function unpictured(rows: RowFailure[], notes: string[] = []) {
	const report = { ...tierOne(rows), notes: [...notes] };
	const { reviewer, calls } = scripted(tooStrict);
	const outcome = await eyeTier(report, { reviewer: () => reviewer });
	expect([outcome, calls.length, report.verdict]).toEqual(['not-run', 0, 'fail']);
	return report.notes.at(-1);
}

describe('the note says why there is no picture pair', () => {
	test('the stored crop differs from this computer’s render: the part was never compared', async () => {
		// A report from a tester before 4 December: a newer one holds the part against the render.
		const drift = picture(`${driftSeen}: the crop has no large area of yellow; rendered here: 41%`);
		expect(await unpictured([drift])).toBe(
			note(
				'no picture pair: the stored design crop differs from how this computer renders the design, and the tester that judged this part did not compare it then: test the part again (harness build adopt <item> --part "<name>"), which holds it against this computer\'s render'
			)
		);
	});

	test('a component reused as it is: no picture of it is taken', async () => {
		const reused =
			'Reused as it is from the shared component list, so judged on its own rows only: the style of e76.';
		expect(await unpictured([failed('style', 'e76')], [reused])).toBe(
			note(
				'no picture pair: a component reused as it is is judged on its own rows and no picture of it is taken'
			)
		);
	});

	test('a part that draws nothing, and a crop that cannot be read', async () => {
		expect(await unpictured([picture('the part draws nothing to picture')])).toBe(
			note('no picture pair: the built part draws nothing to picture')
		);
		expect(await unpictured([picture(`${unpicturedSeen}: main-8.png: no such file`)])).toBe(
			note('no picture pair: the design crop is missing or cannot be read')
		);
	});

	test('anything else: the tester took no picture', async () => {
		expect(await unpictured([failed('style', 'e76')])).toBe(
			note('no picture pair: the tester took no picture of this part')
		);
	});
});

const notSignedIn =
	"the reviewer's Claude CLI is not signed in on this computer: sign it in, or put the signed-in claude first on PATH";
const path = process.env.PATH;

/** A stand-in `claude` first on PATH: asked for its sign-in it answers as told, and leaves a mark. */
function fakeClaude(root: string, loggedIn: boolean) {
	mkdirSync(join(root, 'bin'));
	const said = `#!/bin/sh\necho asked > "${root}/asked"\necho '{ "loggedIn": ${loggedIn}, "authMethod": "none" }'\nexit ${loggedIn ? 0 : 1}\n`;
	writeFileSync(join(root, 'bin/claude'), said);
	chmodSync(join(root, 'bin/claude'), 0o755);
	process.env.PATH = `${join(root, 'bin')}:${path}`;
}

/** A tier-1 fail with its pictures, reviewed by the model reviewer whose runner fails as told. */
const failedReview = (said: string | (() => Promise<never>), loggedIn = true, timeoutMs = 20_000) =>
	withTempDir('part-eye-why-', async (root) => {
		fakeClaude(root, loggedIn);
		if (typeof said === 'string') runner.call.mockRejectedValue(new Error(said));
		else runner.call.mockImplementation(said);
		const report = await pictured(join(root, 'pictures'), tierOne());
		const reviewer = () =>
			eyeReviewerFrom({ model: 'claude-haiku-5-5:max' }, {}, root, { timeoutMs });
		expect(await eyeTier(report, { reviewer })).toBe('not-run');
		return { why: report.notes.at(-1), asked: existsSync(join(root, 'asked')) };
	});

const noResult = (reason: string) => `Claude did not produce a structured result (${reason}).`;

afterEach(() => {
	process.env.PATH = path;
	runner.call.mockReset();
});

describe('the note says why the reviewer gave no answer', () => {
	test('a CLI that says it is not signed in', async () => {
		expect((await failedReview(noResult('authentication'))).why).toBe(note(notSignedIn));
	});

	test('a CLI that ends with an error: its sign-in is asked, and a signed-out one is named', async () => {
		expect(await failedReview(noResult('exit 1'), false)).toEqual({
			why: note(notSignedIn),
			asked: true
		});
	});

	test('a signed-in CLI that ends with an error keeps its exit code', async () => {
		expect((await failedReview(noResult('exit 1'), true)).why).toBe(
			note("the reviewer's Claude CLI ended with an error and gave no answer (exit 1)")
		);
	});

	test.each([
		['provider limit', "the reviewer's Claude account is at its usage limit"],
		['model unavailable', "the reviewer's model is not available to this Claude account"],
		['error_max_budget_usd', 'the review reached its money limit before it gave an answer']
	])('%s, in plain words, without asking for the sign-in', async (reason, plain) => {
		expect(await failedReview(noResult(reason))).toEqual({ why: note(plain), asked: false });
	});

	test('a reviewer stopped at its time limit', async () => {
		// The runner holds the limit from when the call starts (#1326): no signal is handed over.
		const stopped = (_cwd: string, request: { limitMs?: number; signal?: AbortSignal }) =>
			Promise.reject(
				new Error(
					request.signal
						? 'the review was handed a signal of its own'
						: `Eye review ran past the call limit (${(request.limitMs ?? 0) / 1000} s).`
				)
			);
		const { why, asked } = await failedReview(stopped as () => Promise<never>, false, 1000);
		expect(why).toBe(note('the reviewer gave no answer within 1 s of starting'));
		expect(asked).toBe(false);
	});

	test('a reviewer stopped at its time limit: how far it had got is kept in the note', async () => {
		// #1363: without it nothing tells a long thought from a call that never got going.
		const got = 'it was still thinking, about 31400 tokens in';
		const said = `Claude ran past the call limit (150 s): ${got}.`;
		const { why } = await failedReview(said, false, 150_000);
		expect(why).toBe(note(`the reviewer gave no answer within 150 s of starting: ${got}`));
	});

	test('a reviewer this computer was too busy to start', async () => {
		const { why, asked } = await failedReview('Resource queue wait timed out after 100000 ms.');
		expect(why).toBe(note('this computer was too busy to start the reviewer within 100 s'));
		expect(asked).toBe(false);
	});

	test('any other failure is told as it came', async () => {
		expect((await failedReview('Claude ran a different model.')).why).toBe(
			note('Claude ran a different model.')
		);
	});
});
