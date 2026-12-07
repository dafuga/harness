import { setImmediate } from 'node:timers';
import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { waveNote } from '../../../src/commands/development-tooling/build-command/buildTaskWaves';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import {
	buildPlanFixture,
	fakePorts,
	receiptFixture,
	wideBuildPlanFixture
} from './buildTaskFixture';

async function run(receipt: LiveReceipt, plan: PublishedPlan, fake: ReturnType<typeof fakePorts>) {
	let saving = 0;
	let overlapped = false;
	const result = await runTaskBuild(receipt, plan, fake.ports, async () => {
		overlapped ||= ++saving > 1;
		await new Promise<void>((resolve) => setImmediate(resolve));
		saving--;
	});
	const stages = result.taskBuild!.parts.flatMap((part) =>
		part.stages.map((row) => `${part.component}: ${row.stage} ${row.result} ${row.actor}`)
	);
	return { result, stages, overlapped };
}

/** `work <worker> <module> <file>` becomes `work <module>`; other calls stay whole. */
const short = (calls: string[]) =>
	calls.map((call) => (call.startsWith('work') ? `work ${call.split(' ')[2]}` : call));
const works = (calls: string[]) =>
	short(calls)
		.filter((call) => call.startsWith('work'))
		.map((call) => call.slice(5));
function wide(limits: Parameters<typeof receiptFixture>[1] = {}) {
	const plan = wideBuildPlanFixture();
	const receipt = receiptFixture(plan, limits);
	receipt.budgetUsd = 100;
	return { plan, receipt };
}
const timeless = (notes: string[]) => notes.map((note) => note.replace(/[\d.]+ min/g, 'N min'));

describe('parallel build waves', () => {
	test('each wave runs together and lands before the parts that compose it start', async () => {
		const fake = fakePorts();
		const { result } = await run(receiptFixture(), buildPlanFixture(), fake);
		expect(short(fake.calls)).toEqual([
			'feature build-zv81my49pj',
			'register Pill,ListRow,HubListsHeader,HubListsListsTable,HubListsPage',
			'add build-zv81my49pj-pill',
			'add build-zv81my49pj-hub-lists-header',
			'work hub.Pill',
			'work hub.HubListsHeader',
			'land Pill,HubListsHeader',
			'add build-zv81my49pj-list-row',
			'work hub.ListRow',
			'land ListRow',
			'add build-zv81my49pj-hub-lists-lists-table',
			'work hub.HubListsListsTable',
			'land HubListsListsTable',
			'add build-zv81my49pj-hub-lists-page',
			'work hub.HubListsPage',
			'land HubListsPage'
		]);
		expect(fake.peak()).toBe(2);
		expect(result).toMatchObject({ status: 'built', costUsd: 2.5 });
		expect(result.taskBuild!.parts.map((part) => part.landed)).toEqual(Array(5).fill('f00d'));
	});

	test('a wide wave runs up to the concurrency limit, 12 unless set', async () => {
		const { plan, receipt } = wide();
		const fake = fakePorts();
		const { result } = await run(receipt, plan, fake);
		expect(result.taskBuild!.concurrency).toBe(12);
		expect(fake.peak()).toBe(12);
		const order = works(fake.calls);
		expect(order.slice(0, 26).every((module) => module.startsWith('hub.Part'))).toBe(true);
		expect(order.slice(26, 35).every((module) => module.includes('Section'))).toBe(true);
		expect(order).toHaveLength(36);
		expect(order.at(-1)).toBe('hub.HubListDetailPage');
		expect(result.status).toBe('built');

		const narrow = fakePorts();
		await run(wide({ concurrency: 3 }).receipt, plan, narrow);
		expect(narrow.peak()).toBe(3);
		expect(works(narrow.calls)).toHaveLength(36);
	});
});

describe('a failing part and the parts beside it', () => {
	test('a part still being repaired does not hold a later part that does not use it', async () => {
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.HubListsHeader' }));
		const { result } = await run(receiptFixture(), buildPlanFixture(), fake);
		const order = works(fake.calls);
		expect(order.filter((module) => module === 'hub.HubListsHeader')).toHaveLength(3);
		// The list row composes the pill alone: it starts once the pill has landed.
		expect(order.indexOf('hub.ListRow')).toBeLessThan(order.lastIndexOf('hub.HubListsHeader'));
		const calls = short(fake.calls);
		expect(calls.indexOf('land Pill')).toBeGreaterThan(-1);
		expect(calls.indexOf('land Pill')).toBeLessThan(calls.indexOf('work hub.ListRow'));
		const landed = result.taskBuild!.parts.filter((part) => part.landed);
		expect(landed.map((part) => part.component)).toEqual(['Pill', 'ListRow', 'HubListsListsTable']);
		expect(result.status).toBe('build-blocked');
	});

	test('the only part still open in its wave does not hold a later part either', async () => {
		const receipt = receiptFixture();
		const pill = receipt.taskBuild!.parts.find((part) => part.component === 'Pill')!;
		const row = { actor: 'harness part tester', detail: 'as it is', costUsd: 0, minutes: 0 };
		pill.stages.push({ stage: 'tester', result: 'pass', ...row });
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.HubListsHeader' }));
		await run(receipt, buildPlanFixture(), fake);
		const order = works(fake.calls);
		expect(order.filter((module) => module === 'hub.HubListsHeader')).toHaveLength(3);
		expect(order.indexOf('hub.ListRow')).toBeLessThan(order.lastIndexOf('hub.HubListsHeader'));
	});
});

describe('parallel build budget', () => {
	test('each attempt reserves its spend before dispatch, so a wave cannot overrun the cap', async () => {
		const plan = wideBuildPlanFixture();
		const receipt = receiptFixture(plan, { reserveUsd: 0.5 });
		receipt.budgetUsd = 1;
		const fake = fakePorts();
		const { result } = await run(receipt, plan, fake);
		expect(fake.peak()).toBe(2);
		expect(works(fake.calls)).toEqual(['hub.Part1', 'hub.Part2']);
		expect(result).toMatchObject({ status: 'build-blocked', costUsd: 1 });
		const refused = result.taskBuild!.parts.filter((part) =>
			part.stages.some((row) => row.cause === 'budget')
		);
		expect(refused.map((part) => part.component)).toEqual(['Part3']);
	});

	test('a part waits for reserved spend to come back before it is refused', async () => {
		const plan = wideBuildPlanFixture(4, 1);
		const receipt = receiptFixture(plan, { reserveUsd: 0.5 });
		receipt.budgetUsd = 1;
		const fake = fakePorts({ costUsd: 0.1 });
		const { result } = await run(receipt, plan, fake);
		expect(fake.peak()).toBe(2);
		expect(works(fake.calls)).toHaveLength(6);
		expect(result.status).toBe('built');
	});
});

describe('parallel build record', () => {
	test('the receipt and wave notes do not depend on which part finishes first', async () => {
		const { plan } = wide();
		const forward = fakePorts();
		const first = await run(wide().receipt, plan, forward);
		const backward = fakePorts({}, {}, (index) => 40 - index);
		const second = await run(wide().receipt, plan, backward);
		expect(second.stages).toEqual(first.stages);
		expect(first.stages.slice(0, 3)).toEqual([
			'Part1: contracts pass harness task add',
			'Part1: code pass claude-haiku-5-5',
			'Part1: tester pass harness task check'
		]);
		expect(first.overlapped || second.overlapped).toBe(false);
		expect(timeless(backward.notes)).toEqual(timeless(forward.notes));
		expect(forward.notes).toHaveLength(4);
		expect(forward.notes[0]).toMatch(/^\[build:zv81my49pj\] registered 36 targets in one commit/);
		const [head, ...rows] = forward.notes[1].split('\n');
		expect(head).toMatch(
			/^\[build:zv81my49pj\] wave 1 of 3 \| 26 parts, up to 12 at once \| [\d.]+ min \| USD 13\.000 \| 26 passed, 0 failed$/
		);
		expect(rows.map((row) => row.split(' | ')[0])).toEqual(
			Array.from({ length: 26 }, (_, index) => `Part${index + 1}`)
		);
		expect(rows[0]).toMatch(
			/^Part1 \| claude-haiku-5-5 \| tester pass \| [\d.]+ min \| USD 0\.500$/
		);
	});

	test('a part that fails every ladder step blocks only the parts that compose it', async () => {
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.Pill' }));
		const { result } = await run(receiptFixture(), buildPlanFixture(), fake);
		expect(works(fake.calls).sort()).toEqual([
			'hub.HubListsHeader',
			'hub.Pill',
			'hub.Pill',
			'hub.Pill'
		]);
		expect(short(fake.calls)).toContain('land HubListsHeader');
		expect(result.status).toBe('build-blocked');
		expect(fake.notes.at(-1)).toMatch(/1 passed, 1 failed\nPill \| .* \| tester fail \(contract\)/);
	});
});

describe('the wave note of a part whose look was not read', () => {
	test('a look the tester could not read is said beside the part in its wave note', async () => {
		// Run 132 (Reminders): 16 of 16 parts passed without a word on the looks nobody judged.
		// Build #1 (HubScheduledDialog): a look that was not read now fails the part, and says so.
		const { result } = await run(receiptFixture(), buildPlanFixture(), fakePorts());
		const part = result.taskBuild!.parts[0];
		const unread =
			"the design's look could not be read for 1 of this part's design elements (e56); a plan/contract defect the worker cannot fix: re-plan the page";
		const rows = part.stages.map((row) =>
			row.stage === 'tester'
				? {
						...row,
						result: 'fail' as const,
						cause: 'code' as const,
						detail: `judge 0a1b: ${unread}`
					}
				: row
		);
		const wave = { item: 'sbk6zejn71', label: 'wave 1 of 1', limit: 12, minutes: 1 };
		const said = waveNote({ ...wave, parts: [{ part, rows }] }).split('\n')[1];
		expect(said.split(' | ').slice(2)).toEqual([
			'tester fail (code)',
			expect.stringMatching(/min$/),
			expect.stringMatching(/^USD/),
			unread
		]);
		const plain = waveNote({ ...wave, parts: [{ part, rows: part.stages }] }).split('\n')[1];
		expect(plain).toMatch(/^Pill \| .* \| tester pass \| [\d.]+ min \| USD [\d.]+$/);
	});
});
