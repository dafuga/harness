import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { ModelRequest } from '../scripts/contract-pipeline/pipeline.types';
import { completeAssertionRow } from '../scripts/contract-pipeline/pipelineSchemas';
import type { Tester } from '../scripts/contract-pipeline/rowData.types';
import { readRowDataFormats } from '../scripts/contract-pipeline/rowDataFormats';
import { rowDataSettings, runRowData } from '../scripts/contract-pipeline/rowDataRun';

type Row = { caseId: string; evidence: { values: number[] }; [field: string]: unknown };
const unit = 'cli.function.sum';
const readme = [
	'# Tester',
	'## Running',
	'MARKER-PILOT run the pilot.',
	'## Call rows',
	'MARKER-CALL-FORMAT the `invoke` field is {"expect": <value>}.',
	'## Browser rows',
	'The `fixture` field mounts a component.'
].join('\n');
const row = (caseId: string, value: number, data: object = {}): Row => ({
	caseId,
	title: 'Row ' + caseId,
	evidence: { values: [value] },
	fixture: null,
	...data
});
const entry = (caseId: string, expect: number, field = 'invoke') => ({
	caseId,
	field,
	data: JSON.stringify({ expect })
});
const directories: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

function put(cwd: string, name: string, text: string): void {
	mkdirSync(dirname(join(cwd, name)), { recursive: true });
	writeFileSync(join(cwd, name), text);
}

/** A checkout with one unit, its code, a formats file and a tasks directory holding these rows. */
function checkout(rows: Row[]): string {
	const cwd = mkdtempSync(join(tmpdir(), 'row-data-'));
	directories.push(cwd);
	const owns = { source: ['src/sum.ts', 'src/sum.css'] };
	put(cwd, `specification/units/${unit}.json`, JSON.stringify({ owns }));
	put(cwd, 'src/sum.ts', "import { limit } from './limit';\nexport const sum = () => limit;");
	put(cwd, 'src/limit.ts', 'export const limit = 41; // MARKER-DEPENDENCY');
	put(cwd, 'docs/formats.md', readme);
	const instructions = 'Implement.\n' + JSON.stringify({ rules: ['r'], exampleTests: rows });
	const task = {
		id: 't.1',
		module: unit,
		instructions,
		wantedContract: { responsibility: 'Adds.' }
	};
	put(cwd, 'tasks/t.1.json', JSON.stringify(task, null, 1));
	return cwd;
}

/** The fake tester proves a row whose data expects the row's own locked value, and says why not. */
const tester: Tester = (_cwd, tasks) => {
	const doc = JSON.parse(readFileSync(join(tasks, 't.1.json'), 'utf8')) as { instructions: string };
	const details = JSON.parse(doc.instructions.slice(doc.instructions.indexOf('\n') + 1));
	return (details.exampleTests as Row[]).map((entry) => {
		const data = (entry.invoke ?? entry.fixture) as { expect?: number } | null;
		const wanted = entry.evidence.values[0];
		if (!data) return { caseId: entry.caseId, verdict: 'not-expressible', reason: 'no data' };
		if (data.expect === wanted) return { caseId: entry.caseId, verdict: 'proven', reason: '' };
		const reason = `expected ${wanted} but the data expects ${data.expect}`;
		return { caseId: entry.caseId, verdict: 'refused', reason, stage: 'assertion' };
	});
};

/** Run the stage with scripted replies: `unit` for the one call per unit, a caseId for its repairs. */
async function run(rows: Row[], replies: Record<string, object[][]>, judge: Tester = tester) {
	const cwd = checkout(rows);
	const requests: (ModelRequest & { system: string })[] = [];
	const before = readFileSync(join(cwd, 'tasks/t.1.json'), 'utf8');
	const report = await runRowData({
		cwd,
		tasks: join(cwd, 'tasks'),
		out: join(cwd, 'out'),
		units: [],
		signal: new AbortController().signal,
		formats: readRowDataFormats(cwd, 'docs/formats.md'),
		tester: judge,
		adapters: {
			model: async (request) => {
				const system = readFileSync(request.sharedPromptFile ?? '', 'utf8');
				requests.push({ ...request, system });
				const key = /^Row (\S+) of/.exec(request.prompt)?.[1] ?? 'unit';
				const rows = replies[key]?.shift();
				if (!rows) throw new Error('No scripted reply for ' + key);
				return { data: { rows }, model: 'fake', costUsd: 0.01 };
			}
		}
	});
	expect(readFileSync(join(cwd, 'tasks/t.1.json'), 'utf8')).toBe(before);
	const written = JSON.parse(readFileSync(join(cwd, 'out/t.1.json'), 'utf8'));
	const details = JSON.parse(written.instructions.slice(written.instructions.indexOf('\n') + 1));
	const stored = JSON.parse(readFileSync(join(cwd, 'out/row-data.json'), 'utf8'));
	expect(stored.totals).toEqual(report.totals);
	return { cwd, report, requests, rows: details.exampleTests as Row[], before, written };
}

test('data is kept only when the tester proves it; a row unproven after the rounds has none', async () => {
	const replies = { unit: [[entry('a', 1), entry('b', 9)]], b: [[entry('b', 8)], [entry('b', 7)]] };
	const { cwd, report, requests, rows } = await run([row('a', 1), row('b', 2)], replies);
	expect(rows[0].invoke).toEqual({ expect: 1 });
	expect(rows[1]).toEqual(row('b', 2));
	expect(report.units[0]).toMatchObject({ unit, rows: 2, hadData: 0, written: 1, proven: 1 });
	expect(report.units[0].unproven).toEqual([
		{ caseId: 'b', reason: 'refused at assertion: expected 2 but the data expects 7' }
	]);
	expect(report.totals).toMatchObject({ units: 1, rows: 2, proven: 1, unproven: 1, calls: 3 });
	expect(report.totals.costUsd).toBeCloseTo(0.03);
	expect(requests.map((request) => request.stage)).toEqual(Array(3).fill('build-sonnet'));
	for (const round of [0, 1, 2, 3])
		expect(existsSync(join(cwd, 'out/scratch', unit, 'round-' + round, 't.1.json'))).toBe(true);
});

test('the tester’s reason goes back to the model and the second answer is kept', async () => {
	const replies = { unit: [[entry('a', 5)]], a: [[entry('a', 1)]] };
	const { report, requests, rows } = await run([row('a', 1)], replies);
	expect(requests).toHaveLength(2);
	expect(requests[1].prompt).toContain('refused at assertion: expected 1 but the data expects 5');
	expect(requests[1].prompt).toContain('in the field invoke (JSON):\n{"expect":5}');
	expect(rows[0].invoke).toEqual({ expect: 1 });
	expect(report.units[0]).toMatchObject({ written: 1, proven: 1, unproven: [], calls: 2 });
});

test('rows that are proven as they are cost no model call and go out unchanged', async () => {
	const proven = [row('p', 1, { fixture: { expect: 1 } }), row('q', 2, { invoke: { expect: 2 } })];
	const { cwd, report, requests, before, written } = await run(proven, {});
	expect(requests).toEqual([]);
	expect(written).toEqual(JSON.parse(before));
	expect(report.units[0]).toMatchObject({ hadData: 2, written: 0, proven: 2, calls: 0 });
	expect(existsSync(join(cwd, 'out/step-prompts'))).toBe(false);
});

test('a row whose own data is not proven is corrected alone, or loses its data', async () => {
	const rows = [row('p', 1, { fixture: { expect: 1 } }), row('q', 2, { invoke: { expect: 7 } })];
	const fixed = await run(rows, { q: [[entry('q', 2)]] });
	expect(fixed.requests).toHaveLength(1);
	expect(fixed.requests[0].prompt).toContain('expected 2 but the data expects 7');
	expect(fixed.rows[1].invoke).toEqual({ expect: 2 });
	expect(fixed.report.units[0]).toMatchObject({ hadData: 2, written: 1, proven: 2, dropped: [] });
	const lost = await run(rows, { q: [[], [], []] });
	expect(lost.rows[1]).toEqual(row('q', 2));
	expect(lost.rows[0].fixture).toEqual({ expect: 1 });
	expect(lost.report.units[0]).toMatchObject({ proven: 1, dropped: ['q'], calls: 3 });
});

test('a reply that names an unknown row or an unknown field is ignored and reported', async () => {
	const first = [entry('ghost', 1), entry('a', 1, 'recipe'), entry('b', 2)];
	const replies = { unit: [first], a: [[entry('a', 1)]] };
	const { report, requests, rows } = await run([row('a', 1), row('b', 2)], replies);
	expect(report.units[0].ignored).toEqual([
		'The reply named "ghost", which is not a row that was asked for.',
		'The reply put row "a" in "recipe", which is not a data field (fixture, ssr, typeCheck, invoke).'
	]);
	expect(requests[1].prompt).toContain('It has no data yet.');
	expect(requests[1].prompt).toContain('"recipe", which is not a data field');
	expect(rows.map((entry) => entry.caseId)).toEqual(['a', 'b']);
	expect(JSON.stringify(rows)).not.toContain('recipe');
	expect(report.units[0]).toMatchObject({ written: 2, proven: 2, unproven: [] });
});

test('the formats file is read from its path and its sections reach the prompt with the code', async () => {
	const { cwd, requests } = await run([row('a', 1)], { unit: [[entry('a', 1)]] });
	vi.stubEnv('HARNESS_ROW_DATA_FORMATS', 'docs/formats.md');
	const formats = readRowDataFormats(cwd);
	expect(formats.documented).toEqual(['fixture', 'invoke']);
	expect(formats.undocumented).toEqual(['ssr', 'typeCheck']);
	expect(formats.text).toContain('MARKER-CALL-FORMAT');
	expect(formats.text).not.toContain('MARKER-PILOT');
	const { system, prompt } = requests[0];
	for (const part of [formats.text, 'src/sum.css', 'MARKER-DEPENDENCY', '"responsibility":"Adds."'])
		expect(system).toContain(part);
	expect(system).toContain("--- src/sum.ts\nimport { limit } from './limit';");
	expect(prompt).toContain('Write the data for these 1 rows of ' + unit);
	expect(prompt).toContain('"caseId":"a"');
	put(cwd, 'docs/plain.md', '# Notes\nNo section names a field.');
	expect(readRowDataFormats(cwd, 'docs/plain.md').text).toBe('# Notes\nNo section names a field.');
	expect(() => readRowDataFormats(cwd, 'docs/none.md')).toThrow('No row data formats at');
});

test('a tester that cannot run leaves the document as it came and costs nothing', async () => {
	const rows = [row('a', 1), row('q', 2, { invoke: { expect: 7 } })];
	const down: Tester = () => 'error: Module not found';
	const { report, requests, before, written } = await run(rows, {}, down);
	expect(requests).toEqual([]);
	expect(written).toEqual(JSON.parse(before));
	expect(report.units[0].error).toBe('The shared tester did not run: error: Module not found');
	expect(report.totals).toMatchObject({ proven: 0, errors: 1, calls: 0, costUsd: 0 });
});

test('rows validate with or without later data, and the stage switch picks the model', () => {
	const complete = {
		...row('a', 1),
		evidence: { lane: 'node', values: [1], throws: null },
		...{ state: 'ok', arrange: 'two numbers', assert: 'returns 1', call: 'sum()' },
		...{ kind: 'state', subject: 'sum' }
	};
	expect(completeAssertionRow.safeParse(complete).success).toBe(true);
	const kept = completeAssertionRow.parse({ ...complete, invoke: { any: ['json'] } });
	expect(kept.invoke).toEqual({ any: ['json'] });
	expect(completeAssertionRow.safeParse({ ...complete, recipe: {} }).success).toBe(false);
	expect(rowDataSettings({})).toMatchObject({ stage: 'build-sonnet', rounds: 2, parallel: 3 });
	expect(rowDataSettings({ HARNESS_ROW_DATA_STAGE: 'build' }).stage).toBe('build');
	expect(() => rowDataSettings({ HARNESS_ROW_DATA_STAGE: 'opus' })).toThrow('it takes contract');
});
