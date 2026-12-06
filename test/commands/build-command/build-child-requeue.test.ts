import { describe, expect, test } from 'vitest';
import { blamedChildren } from '../../../src/commands/development-tooling/build-command/buildChildRequeue';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuildJudge } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const box = { x: 0, y: 0, width: 80, height: 20 };
const judge: BuildJudge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'cd34'.repeat(16),
	out: '/builds/part-tester/HubListsPage/run-test'
};

const fixedRows: BuildRows = {
	parts: [
		{ part: 'Pill', rows: [{ id: 'e9', kind: 'text', value: 'Open', box }] },
		{ part: 'List row', rows: [{ id: 'e12', kind: 'text', value: 'Groceries', box }] },
		{ part: 'Header', rows: [{ id: 'e20', kind: 'text', value: 'Lists', box }] },
		{ part: 'Lists table', rows: [{ id: 'e30', kind: 'text', value: 'All lists', box }] },
		{ part: 'HubListsPage', rows: [{ id: 'e20', kind: 'text', value: 'Lists', box }] }
	],
	page: []
};

describe('identifying blamed child parts from a page tester failure', () => {
	test('finds a built child named by component, plan name, target path, or owned row id', () => {
		const build = receiptFixture().taskBuild!;
		const page = build.parts.find((part) => part.kind === 'page')!;
		const header = build.parts.find((part) => part.name === 'Header')!;
		const table = build.parts.find((part) => part.name === 'Lists table')!;
		for (const child of [header, table])
			child.stages.push({
				stage: 'tester',
				actor: 'harness part tester',
				result: 'pass',
				detail: 'ok',
				minutes: 0.1,
				costUsd: 0
			});
		expect(
			blamedChildren(page, 'judge h: HubListsHeader failed to render', build.parts).map(
				(p) => p.name
			)
		).toEqual(['Header']);
		expect(
			blamedChildren(
				page,
				'judge h: e30 expected "All lists"; seen missing',
				build.parts,
				fixedRows
			).map((p) => p.name)
		).toEqual(['Lists table']);
		expect(blamedChildren(page, 'judge h: unrelated page error', build.parts, fixedRows)).toEqual(
			[]
		);
	});
});

/** A page turn that failed its check without a session to repair in: one turn is left. */
const judgedOnce = {
	status: 'failed',
	error: 'Declared task check failed and the provider did not report a resumable session.',
	checkPassed: false,
	turns: 1
};

describe('requeueing a child part when the page tester names it', () => {
	test('a child that spent its whole ladder is not rebuilt for the page', async () => {
		let headerRuns = 0;
		const fake = fakePorts((module) => {
			if (module !== 'hub.HubListsHeader') return module === 'hub.HubListsPage' ? judgedOnce : {};
			// Two steps failed the tester and the third passed: nothing is left to rebuild it with.
			return { checkPassed: ++headerRuns === 3, turns: 2 };
		});
		const landed = fake.ports.source;
		fake.ports.judge = async () => judge;
		fake.ports.source = async (path) =>
			path === judge.rows ? JSON.stringify(fixedRows) : landed(path);
		fake.ports.verdict = async () => 'HubListsHeader expected text "Lists"; seen hidden';
		const receipt = await runTaskBuild(
			receiptFixture(),
			buildPlanFixture(),
			fake.ports,
			async () => undefined
		);
		expect(receipt.status).toBe('build-blocked');
		expect(headerRuns).toBe(3);
	});

	test('rebuilds and lands the blamed child once, then retries the page to built', async () => {
		const plan = buildPlanFixture();
		let headerRuns = 0;
		let pageRuns = 0;
		const fake = fakePorts((module) => {
			if (module === 'hub.HubListsHeader') {
				headerRuns++;
				return { checkPassed: true, checkpoint: `header-${headerRuns}` };
			}
			if (module === 'hub.HubListsPage') {
				pageRuns++;
				const checkpoint = `page-${pageRuns}`;
				return headerRuns >= 2 ? { checkPassed: true, checkpoint } : { ...judgedOnce, checkpoint };
			}
			return { checkPassed: true };
		});
		const landed = fake.ports.source;
		fake.ports.judge = async () => judge;
		fake.ports.source = async (path) =>
			path === judge.rows ? JSON.stringify(fixedRows) : landed(path);
		fake.ports.verdict = async (_judge, part) =>
			part.kind === 'page' && headerRuns < 2
				? 'HubListsHeader expected text "Lists"; seen hidden'
				: '1 rows seen';

		const receipt = await runTaskBuild(receiptFixture(), plan, fake.ports, async () => undefined);
		expect(receipt.status).toBe('built');
		expect(headerRuns).toBe(2);
		expect(pageRuns).toBe(2);
		expect(fake.notes.some((note) => note.includes('requeued Header'))).toBe(true);
		const header = receipt.taskBuild!.parts.find((part) => part.name === 'Header')!;
		expect(header.stages.some((row) => row.actor === 'page requeue' && row.result === 'fail')).toBe(
			true
		);
		expect(header.stages.at(-1)).toMatchObject({ stage: 'tester', result: 'pass' });
	});

	test('requeues a blamed child at most once so a persistent failure blocks instead of looping', async () => {
		const plan = buildPlanFixture();
		let headerRuns = 0;
		const fake = fakePorts((module) => {
			if (module === 'hub.HubListsHeader') headerRuns++;
			return module === 'hub.HubListsPage' ? judgedOnce : { checkPassed: true };
		});
		const landed = fake.ports.source;
		fake.ports.judge = async () => judge;
		fake.ports.source = async (path) =>
			path === judge.rows ? JSON.stringify(fixedRows) : landed(path);
		fake.ports.verdict = async (_judge, part) =>
			part.kind === 'page' ? 'HubListsHeader expected text "Lists"; seen hidden' : '1 rows seen';

		const receipt = await runTaskBuild(receiptFixture(), plan, fake.ports, async () => undefined);
		expect(receipt.status).toBe('build-blocked');
		expect(headerRuns).toBe(2);
	});
});
