import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { parse } from 'yaml';

interface Job {
	steps: { name?: string; run?: string }[];
}
const load = (name: string) =>
	(parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8')) as { jobs: Record<string, Job> })
		.jobs;
const script = (jobs: Record<string, Job>, job: string, name: string) =>
	jobs[job].steps.find((step) => step.name?.startsWith(name))!.run!;

const verify = load('harness-verify');
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const created: string[] = [];
afterEach(() => {
	while (created.length) rmSync(created.pop()!, { recursive: true, force: true });
});

function runner() {
	const temp = mkdtempSync(join(tmpdir(), 'harness-ci-parts-'));
	created.push(temp);
	const run = (text: string, env: Record<string, string> = {}, prefix = '') =>
		spawnSync('/bin/bash', ['-e', '-o', 'pipefail', '-c', prefix + text], {
			encoding: 'utf8',
			env: {
				PATH: process.env.PATH,
				COMMIT: head,
				RUNNER_TEMP: temp,
				GITHUB_OUTPUT: join(temp, 'output'),
				GITHUB_STEP_SUMMARY: join(temp, 'summary'),
				...env
			}
		});
	const read = (path: string) => JSON.parse(readFileSync(join(temp, path), 'utf8')) as unknown;
	return { temp, run, read };
}

test.each([
	[0, 1],
	[90, 1],
	[91, 2],
	[492, 6],
	[3000, 8]
])('%i units become %i parts with every unit in exactly one', (units, parts) => {
	const { temp, run, read } = runner();
	const ids = Array.from({ length: units }, (_, i) => 'unit-' + String(i));
	writeFileSync(join(temp, 'list'), JSON.stringify(ids) + '\n');
	const split = run(
		script(verify, 'select', 'Split affected units'),
		{ FULL: 'true' },
		'bun() { echo noise; cat "$RUNNER_TEMP/list"; }\n'
	);
	expect(split.stderr).toBe('');
	const files = readdirSync(join(temp, 'parts'));
	expect(files).toHaveLength(parts);
	const found = files.flatMap((file) => read(join('parts', file)) as string[]);
	expect(found.sort()).toEqual(ids.sort());
	const list = JSON.stringify(Array.from({ length: parts }, (_, i) => i));
	expect(readFileSync(join(temp, 'output'), 'utf8')).toContain(`parts=${list}\n`);
});

const part = (id: string, changes: object = {}) => ({
	head,
	tree: 'c'.repeat(40),
	trial: false,
	passed: true,
	total: 2,
	cached: 1,
	elapsedMs: 5,
	rows: [{ id, elapsedMs: 5 }],
	...changes
});

function joinParts(results: object[], expected: number) {
	const ci = runner();
	for (const [i, result] of results.entries()) {
		mkdirSync(join(ci.temp, 'results', String(i)), { recursive: true });
		writeFileSync(join(ci.temp, 'results', String(i), 'units.json'), JSON.stringify(result) + '\n');
	}
	const parts = JSON.stringify(Array.from({ length: expected }, (_, i) => i));
	const joined = ci.run(script(verify, 'focused', 'Join the parts'), {
		PARTS: parts,
		AGAINST: base
	});
	expect(joined.stderr).toBe('');
	const verdict = ci.run(script(verify, 'focused', 'Fail when a part'));
	mkdirSync(join(ci.temp, 'receipts'));
	writeFileSync(join(ci.temp, 'receipts/units.json'), JSON.stringify(ci.read('units.json')));
	const evidence = ci.run(script(load('harness-evidence'), 'publish', 'Validate and summarize'));
	return { passed: verdict.status === 0, evidence: evidence.status === 0 };
}

test('all parts passed: one result passes and the evidence check accepts it', () => {
	expect(joinParts([part('one'), part('two')], 2)).toEqual({ passed: true, evidence: true });
	const known = { rows: [{ id: 'two', error: 'old' }], gate: { known: ['two'], blocking: [] } };
	expect(joinParts([part('one'), part('two', known)], 2)).toEqual({ passed: true, evidence: true });
});

test('a failed, missing, foreign or unselected part never passes', () => {
	const failed = part('two', { passed: false, rows: [{ id: 'two', error: 'new' }] });
	const cases: [object[], number][] = [
		[[part('one'), failed], 2],
		[[part('one')], 2],
		[[part('one'), part('two', { head: base })], 2],
		[[], 0]
	];
	for (const [results, expected] of cases)
		expect(joinParts(results, expected)).toEqual({ passed: false, evidence: false });
});
