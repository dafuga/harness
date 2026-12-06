import { rm } from 'node:fs/promises';
import { describe, expect, test, vi } from 'vitest';
import {
	eyeReviewAsked,
	eyeReviewerFrom
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import { partReportLines } from '../../../src/commands/development-tooling/build-command/part-tester/partReport';
import { unreadFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partUnread';
import type { RowFailure } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { failed, pictured, real, scripted, strictRows, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

/** A tier-1 fail with its picture pair on disk, and a reviewer that answers one scripted reply. */
const reviewed = (reply: unknown, rows = strictRows(), more: Parameters<typeof scripted>[1] = {}) =>
	withTempDir('part-eye-tier-', async (folder) => {
		const report = await pictured(folder, tierOne(rows));
		const { reviewer, calls } = scripted(reply, more);
		const outcome = await eyeTier(report, { reviewer: () => reviewer });
		return { report, outcome, calls };
	});

const notRun = /^eye review did not run: .*the tier-1 fail stands/;

describe('which tier-1 verdicts reach the eye review', () => {
	test('a tier-1 pass asks no reviewer', async () => {
		const { report, outcome, calls } = await reviewed(tooStrict, []);
		expect(outcome).toBe('pass');
		expect(calls).toHaveLength(0);
		expect(report).toMatchObject({ verdict: 'pass', failures: [], notes: [] });
		expect(report.eyeReview).toBeUndefined();
	});

	test.each(['render', 'compose', 'scaffold', 'swap', 'slot'] as RowFailure['check'][])(
		'a %s row is never excused and asks no reviewer',
		async (check) => {
			const rows = [...strictRows(), failed(check, 'Part.svelte')];
			const { report, outcome, calls } = await reviewed(tooStrict, rows);
			expect(outcome).toBe('unexcused');
			expect(calls).toHaveLength(0);
			expect(report).toMatchObject({ verdict: 'fail', failures: rows, notes: [] });
			expect(report.tolerated).toBeUndefined();
		}
	);

	test('a look nobody read is never excused and asks no reviewer', async () => {
		const unread = unreadFailures(
			{ look: 'the artboard moved', rows: { part: 'Pill', rows: [] }, target: 'Pill.svelte' },
			'1440x960'
		);
		const { report, outcome, calls } = await reviewed(tooStrict, [...strictRows(), ...unread]);
		expect([outcome, calls.length, report.verdict]).toEqual(['unexcused', 0, 'fail']);
		expect(report.failures).toHaveLength(3);
	});

	test.each(['picture', 'style', 'look', 'surface', 'beside', 'order', 'phone', 'example'])(
		'a %s row is shown to the reviewer with both pictures',
		async (check) => {
			const rows = [failed(check as RowFailure['check'])];
			const { calls } = await reviewed(tooStrict, rows);
			expect(calls).toHaveLength(1);
			expect(calls[0].rows).toEqual(rows);
			expect(calls[0].design.subarray(1, 4).toString()).toBe('PNG');
			expect(calls[0].built.readUInt32BE(16)).toBe(40);
		}
	);
});

describe('what the eye review decides', () => {
	test('TOO STRICT passes the part and keeps the tier-1 rows apart from the failures', async () => {
		const { report, outcome } = await reviewed(tooStrict, strictRows(), { costUsd: 0.021 });
		expect(outcome).toBe('too-strict');
		expect(report).toMatchObject({ verdict: 'pass', failures: [], tolerated: strictRows() });
		expect(report.eyeReview).toMatchObject({
			...{ verdict: 'too-strict', reason: tooStrict.reason },
			...{ model: 'claude-sonnet-5-5', effort: 'high', costUsd: 0.021 }
		});
		expect(report.eyeReview?.key).toMatch(/^[0-9a-f]{64}$/);
		expect(report.notes).toEqual([
			'PASS, tolerated by eye review: e212 [look 1440x960] expected: the icon (e212) drawn as the design has it; seen: another icon',
			expect.stringMatching(/^PASS, tolerated by eye review: shared-5\.png \[picture 1440x960\]/)
		]);
	});

	test('REAL from a reviewer shown the rows is narrowed to the rows it holds real', async () => {
		const rows = [failed('example', 'e36'), failed('style', 'e37'), failed('picture', 'p.png')];
		const { report, outcome } = await reviewed(real(1, 3), rows, { rows: true });
		expect(outcome).toBe('real');
		expect(report).toMatchObject({ verdict: 'fail', failures: [rows[0], rows[2]] });
		expect(report.tolerated).toEqual([rows[1]]);
		expect(report.eyeReview).toMatchObject({ verdict: 'real', reason: real().reason });
		expect(report.notes).toEqual([expect.stringContaining('tolerated by eye review: e37')]);
	});

	test('REAL from a blind reviewer keeps every row, whatever it numbers', async () => {
		const { report, outcome } = await reviewed(real(2));
		expect(outcome).toBe('real');
		expect(report.failures).toEqual(strictRows());
		expect(report.tolerated).toBeUndefined();
	});
});

describe('the eye review fails closed', () => {
	const stands = (report: Awaited<ReturnType<typeof reviewed>>['report']) => {
		expect(report).toMatchObject({ verdict: 'fail', failures: strictRows() });
		expect(report.notes).toEqual([expect.stringMatching(notRun)]);
		expect(report.eyeReview).toBeUndefined();
		expect(report.tolerated).toBeUndefined();
	};

	test('no picture pair: the reviewer is not asked and the fail stands', async () => {
		const report = tierOne();
		const { reviewer, calls } = scripted(tooStrict);
		expect(await eyeTier(report, { reviewer: () => reviewer })).toBe('not-run');
		expect(calls).toHaveLength(0);
		stands(report);
		expect(report.notes[0]).toContain('no picture pair');
	});

	test('a built picture that is gone: the fail stands', () =>
		withTempDir('part-eye-gone-', async (folder) => {
			const report = await pictured(folder, tierOne());
			await rm(report.picture!.built);
			const { reviewer, calls } = scripted(tooStrict);
			expect(await eyeTier(report, { reviewer: () => reviewer })).toBe('not-run');
			expect(calls).toHaveLength(0);
			stands(report);
		}));

	test('a reviewer that is unavailable: the fail stands', () =>
		withTempDir('part-eye-none-', async (folder) => {
			const report = await pictured(folder, tierOne());
			const reviewer = () => {
				throw new RangeError('unknown model "sonnet-9"');
			};
			expect(await eyeTier(report, { reviewer })).toBe('not-run');
			stands(report);
			expect(report.notes[0]).toContain('unknown model "sonnet-9"');
		}));

	test('a reviewer error: the fail stands', async () => {
		const { report, outcome, calls } = await reviewed(new Error('Claude session stopped.'));
		expect([outcome, calls.length]).toEqual(['not-run', 1]);
		stands(report);
		expect(report.notes[0]).toContain('Claude session stopped.');
	});

	test.each([
		['no object', 'TOO STRICT'],
		['an unknown verdict', { ...tooStrict, verdict: 'fine' }],
		['no reason', { verdict: 'too-strict', realRows: [] }],
		['too strict with real rows', { ...tooStrict, realRows: [1] }]
	])('an unparsable answer (%s): the fail stands', async (_name, reply) => {
		const { report, outcome } = await reviewed(reply);
		expect(outcome).toBe('not-run');
		stands(report);
	});
});

describe('mock mode', () => {
	const mocked = (script: string) =>
		withTempDir('part-eye-mock-', async (folder) => {
			const report = await pictured(folder, tierOne());
			const reviewer = () => eyeReviewerFrom({}, { HARNESS_BUILD_MOCK_EYE: script }, folder);
			return { outcome: await eyeTier(report, { reviewer }), report };
		});

	test('the switch swaps in the fake: no model call, and the output says MOCK', async () => {
		runner.call.mockReset();
		const strict = await mocked('too-strict');
		expect(strict.outcome).toBe('too-strict');
		expect(strict.report.eyeReview).toMatchObject({ mock: true, verdict: 'too-strict' });
		expect(partReportLines(strict.report).join('\n')).toContain('eye review MOCK TOO STRICT');
		const kept = await mocked('real');
		expect(kept.report).toMatchObject({ verdict: 'fail', failures: strictRows() });
		expect(partReportLines(kept.report).join('\n')).toContain('eye review MOCK REAL');
		expect((await mocked('1')).outcome).toBe('real');
		expect((await mocked('unavailable')).outcome).toBe('not-run');
		expect(runner.call).toHaveBeenCalledTimes(0);
	});

	test('a part check reviews only when it names a reviewer or the switch is on', () => {
		expect(eyeReviewAsked({}, {})).toBe(false);
		expect(eyeReviewAsked({}, { HARNESS_BUILD_MOCK_EYE: '0' })).toBe(false);
		expect(eyeReviewAsked({}, { HARNESS_BUILD_MOCK_EYE: 'too-strict' })).toBe(true);
		expect(eyeReviewAsked({ model: 'claude-sonnet-5-5:high' }, {})).toBe(true);
		expect(eyeReviewAsked({ disputed: 'fable' }, {})).toBe(true);
	});

	test('the fake is refused in production', () => {
		const env = { HARNESS_BUILD_MOCK_EYE: 'too-strict', NODE_ENV: 'production' };
		expect(() => eyeReviewerFrom({}, env, '/repo')).toThrow(/MOCK eye reviewer is refused/);
	});

	test('without the switch the build model runner is asked once, with both pictures', () =>
		withTempDir('part-eye-live-', async (folder) => {
			runner.call.mockReset();
			runner.call.mockResolvedValue({ model: 'claude-haiku-5-5', costUsd: 0.09, data: real(2) });
			const report = await pictured(folder, tierOne());
			const reviewer = () => eyeReviewerFrom({ disputed: true }, {}, folder);
			expect(await eyeTier(report, { reviewer })).toBe('real');
			expect(runner.call).toHaveBeenCalledTimes(1);
			const [cwd, request] = runner.call.mock.calls[0];
			expect(cwd).toBe(folder);
			expect(request).toMatchObject({ model: 'claude-haiku-5-5', effort: 'max' });
			expect(request.images.map((image: Buffer) => image.readUInt32BE(16))).toEqual([42, 40]);
			for (const word of ['Failed rows', 'e212', 'another icon', '[look'])
				expect(request.prompt).not.toContain(word);
			expect(report.eyeReview).toMatchObject({ model: 'claude-haiku-5-5', costUsd: 0.09 });
			expect(report.eyeReview?.mock).toBeUndefined();
			expect(report.failures).toEqual(strictRows());
		}));
});
