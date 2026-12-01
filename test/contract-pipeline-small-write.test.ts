import { expect, it } from 'vitest';
import type { FixtureProbe } from '../scripts/contract-pipeline/fixtureProbe';
import type { PipelineRun, WriterWork } from '../scripts/contract-pipeline/pipeline.types';
import { rowProblem, smallWrite } from '../scripts/contract-pipeline/smallWrite';

const none = { role: null, name: null, selector: null };
const fixture = {
	file: 'Menu.svelte',
	props: '{"label":"Sort"}',
	answers: [{ prop: 'onpick', how: 'records' as const, value: null }],
	bindings: [],
	children: null,
	path: null,
	actions: [{ do: 'click' as const, ...none, role: 'button', name: 'Sort', value: null }],
	checks: [{ read: 'calls' as const, ...none, of: 'onpick', expect: 1 }]
};
const outline = [
	{ caseId: 'sum', state: 'ok', kind: 'state', subject: 'ok', title: 'Sum', lane: 'node' },
	{ caseId: 'pick', state: 'open', kind: 'state', subject: 'open', title: 'Pick', lane: 'browser' }
];
const written = (lane: 'node' | 'browser', values: unknown[], data: unknown) => ({
	evidence: { lane, values, throws: null },
	fixture: data,
	title: 'changed by the model',
	state: 'other',
	arrange: 'a',
	assert: 'b',
	caseId: 'other',
	call: 'c',
	kind: 'state',
	subject: 'other'
});

function fakeRun(replies: Record<string, unknown[]>) {
	const prompts: string[] = [];
	const events: Record<string, unknown>[] = [];
	const run = {
		scope: { sources: new Map([['demo.unit', { 'packages/demo/src/Menu.svelte': '<button/>' }]]) },
		record: (event: Record<string, unknown>) => events.push(event),
		call: async (_stage: string, _schema: unknown, prompt: string) => {
			prompts.push(prompt);
			if (prompt.includes('SMALL STEPS')) return replies.outline.shift();
			const caseId = /"listed":\{"row":\{"caseId":"([^"]+)"/.exec(prompt)?.[1] ?? '';
			const reply = replies[caseId].shift();
			if (reply instanceof Error) throw reply;
			return reply;
		}
	} as unknown as PipelineRun;
	const work = { unit: { id: 'demo.unit' }, sourceBindings: { uses: [], provides: [] } };
	return { run, work: work as unknown as WriterWork, prompts, events };
}

const listed = { changes: [{ id: 'demo.unit', draft: { states: [], exampleTests: outline } }] };

it('lists the rows in one call, then writes each row in its own call and runs a browser row', async () => {
	const probed: string[] = [];
	const probe: FixtureProbe = async (_fixture, target) => void probed.push(target.caseId);
	const { run, work, prompts, events } = fakeRun({
		outline: [listed],
		sum: [written('node', [3], fixture)],
		pick: [written('browser', [1], fixture)]
	});
	const draft = await smallWrite(work, 'WRITER PROMPT', run, probe);
	expect(prompts).toHaveLength(3);
	expect(prompts[0]).toContain('WRITER PROMPT');
	expect(prompts[0]).toContain('this call only lists');
	expect(prompts[1]).toContain('Write exactly one row');
	expect(draft.exampleTests.map((row) => [row.caseId, row.state, row.title])).toEqual([
		['sum', 'ok', 'Sum'],
		['pick', 'open', 'Pick']
	]);
	expect(draft.exampleTests[0].fixture).toBeNull();
	expect(probed).toEqual(['pick']);
	expect(events.filter((event) => event.event === 'check-written' && event.ok)).toHaveLength(2);
});

it('asks again only for the row whose run failed, with the result', async () => {
	let runs = 0;
	const probe: FixtureProbe = async () => (runs++ ? undefined : 'locator.click: Timeout 4000ms');
	const { run, work, prompts, events } = fakeRun({
		outline: [listed],
		sum: [written('node', [3], null)],
		pick: [written('browser', [1], fixture), written('browser', [1], fixture)]
	});
	const draft = await smallWrite(work, 'WRITER PROMPT', run, probe);
	expect(prompts).toHaveLength(4);
	expect(prompts.filter((prompt) => prompt.includes('locator.click: Timeout 4000ms'))).toHaveLength(
		1
	);
	expect(prompts[3]).toContain('"previous":{');
	expect(prompts[3].indexOf('"sources"')).toBeLessThan(prompts[3].indexOf('"listed"'));
	expect(draft.exampleTests).toHaveLength(2);
	const pick = events.filter((event) => event.caseId === 'pick').map((event) => event.ok);
	expect(pick).toEqual([false, true]);
});

it('refuses a browser row without usable fixture data or with a value no check expects', () => {
	const row = (values: unknown[], data: unknown) =>
		written('browser', values, data) as Parameters<typeof rowProblem>[0];
	expect(rowProblem(row([1], null))).toContain('fixture is null');
	expect(rowProblem(row([1], { ...fixture, props: '{bad' }))).toContain('cannot be turned');
	expect(rowProblem(row([1, 'x'], fixture))).toContain('["x"]');
	expect(rowProblem(row([1], fixture))).toBeUndefined();
});

it('retries one row whose call timed out without restarting the module', async () => {
	const { run, work, prompts, events } = fakeRun({
		outline: [listed],
		sum: [
			new Error('Sonnet produced no stream output for 75 seconds.'),
			written('node', [3], null)
		],
		pick: [written('browser', [1], fixture)]
	});
	const draft = await smallWrite(work, 'WRITER PROMPT', run, async () => undefined);
	expect(prompts.filter((prompt) => prompt.includes('this call only lists'))).toHaveLength(1);
	expect(draft.exampleTests.map((row) => row.caseId)).toEqual(['sum', 'pick']);
	expect(events.filter((event) => event.event === 'check-call-failed')).toHaveLength(1);
});
