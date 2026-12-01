import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { ModelRequest } from '../scripts/contract-pipeline/pipeline.types';
import { implementTask } from '../scripts/contract-pipeline/stepImplement';
import { keepRound } from '../scripts/contract-pipeline/stepRounds';
import { causeOf, checkScore, failedCheck } from '../scripts/contract-pipeline/stepScore';

const unit = 'cli.function.sum';
const directories: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

const row = (caseId: string, data: object = {}) => ({
	caseId,
	title: 'Row ' + caseId,
	evidence: { values: [41] },
	fixture: null,
	...data
});
const verdict = (caseId: string, kind: string, reason = '') => ({
	caseId,
	verdict: kind,
	reason,
	stage: kind === 'refused' ? 'assertion' : undefined
});
/** Stands in for the shared tester: each run prints the next scripted list of verdicts. */
const fakeTester = [
	"import { existsSync, readFileSync, writeFileSync } from 'node:fs';",
	"const run = existsSync('runs.txt') ? Number(readFileSync('runs.txt', 'utf8')) : 0;",
	"writeFileSync('runs.txt', String(run + 1));",
	"const script = JSON.parse(readFileSync('verdicts.json', 'utf8'));",
	"const unitId = process.argv[process.argv.indexOf('--units') + 1];",
	'console.log(JSON.stringify([{ unitId, rows: script[Math.min(run, script.length - 1)] }]));'
].join('\n');

function put(cwd: string, name: string, text: string): void {
	mkdirSync(dirname(join(cwd, name)), { recursive: true });
	writeFileSync(join(cwd, name), text);
}

/** A checkout with one unit, a dependency, a tester tasks directory and scripted tester runs. */
function checkout(verdicts: object[][]): string {
	const cwd = mkdtempSync(join(tmpdir(), 'implement-rounds-'));
	directories.push(cwd);
	put(
		cwd,
		'src/sum.ts',
		"import { limit } from './limit';\nexport const sum = () => limit; // SECRET"
	);
	put(cwd, 'src/limit.ts', 'export const limit = 41; // MARKER-DEPENDENCY');
	put(cwd, 'scripts/contract-tester.ts', fakeTester);
	put(cwd, 'verdicts.json', JSON.stringify(verdicts));
	const rows = [row('a', { invoke: { args: ['MARKER-DATA'] } }), row('b'), row('c', { ssr: {} })];
	const details = JSON.stringify({ exampleTests: rows });
	put(cwd, 'tasks/t.1.json', JSON.stringify({ module: unit, instructions: 'Do.\n' + details }));
	mkdirSync(join(cwd, 'out'));
	vi.stubEnv('HARNESS_STEP_TESTER_TASKS', join(cwd, 'tasks'));
	vi.stubEnv('HARNESS_STEP_FROZEN_TESTS', '');
	vi.stubEnv('HARNESS_IMPLEMENT_ROUNDS', '3');
	return cwd;
}

async function run(cwd: string, module = { id: unit, files: ['src/sum.ts'] }) {
	const requests: (ModelRequest & { system: string })[] = [];
	const frozen = JSON.stringify({ exampleTests: [row('a'), row('b'), row('c')] });
	const implemented = await implementTask({
		task: {
			module,
			verificationFiles: [],
			instructions: 'Implement.\n' + frozen,
			wantedContract: { responsibility: 'Adds.' }
		} as unknown as Parameters<typeof implementTask>[0]['task'],
		cwd,
		out: join(cwd, 'out'),
		signal: new AbortController().signal,
		adapters: {
			model: async (request) => {
				const system = readFileSync(request.sharedPromptFile ?? '', 'utf8');
				requests.push({ ...request, system });
				const source = `import { limit } from './limit';\nexport const sum = ${requests.length};`;
				return { data: { source }, model: 'fake', costUsd: 0.01 };
			}
		}
	});
	const events = readFileSync(join(cwd, 'out/events.ndjson'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as Record<string, unknown>)
		.filter((event) => event.event === 'implement-round' && event.unit === module.id);
	return { implemented, requests, events, saved: join(cwd, 'out/implemented', module.id) };
}

test('only a check the tester decided against the code goes back, with the judge’s data', async () => {
	const stay = [verdict('b', 'not-expressible', 'no data'), verdict('c', 'contract-defect', 'bad')];
	const cwd = checkout([
		[verdict('a', 'refused', 'got 1, the row expects 41'), ...stay],
		[verdict('a', 'proven'), ...stay]
	]);
	const { implemented, requests, events, saved } = await run(cwd);
	// Two calls: the first writing and one repair. b and c never start a round of their own.
	expect(requests).toHaveLength(2);
	expect(implemented.rounds).toBe(1);
	expect(requests[0].system).toContain('"invoke":{"args":["MARKER-DATA"]}');
	expect(requests[0].system).toContain(
		'--- src/limit.ts\nexport const limit = 41; // MARKER-DEPENDENCY'
	);
	expect(requests[0].system + requests[0].prompt + requests[1].prompt).not.toContain('SECRET');
	expect(requests[1].prompt).toContain(
		'CHECK Row a #a\nCHECK AS THE JUDGE RUNS IT (the row with its tester data):\n' +
			JSON.stringify(row('a', { invoke: { args: ['MARKER-DATA'] } })) +
			'\nRESULT:\nrefused at assertion: got 1, the row expects 41'
	);
	expect(requests[1].prompt).not.toMatch(/Row b|Row c/);
	expect(implemented.result.failed.map(failedCheck)).toMatchObject([
		{ name: 'Row b #b', cause: 'undecided', diagnostic: 'undecided: no data' },
		{ name: 'Row c #c', cause: 'check', diagnostic: 'contract-defect: bad' }
	]);
	expect(checkScore(implemented.result.outcomes)).toEqual({
		decided: 1,
		decidedPassed: 1,
		passOfDecided: true,
		failedCauses: { code: 0, undecided: 1, check: 1 },
		timedOut: 0
	});
	// Every judged round is kept beside the final code, and the events name the failed checks.
	const code = (path: string) => readFileSync(join(saved, path), 'utf8');
	expect(code('round-0/src/sum.ts')).toContain('export const sum = 1;');
	expect(code('round-1/src/sum.ts')).toContain('export const sum = 2;');
	expect(code('src/sum.ts')).toBe(code('round-1/src/sum.ts'));
	expect(JSON.parse(code('round-0/checks.json')).failedChecks[0]).toEqual({
		name: 'Row a #a',
		cause: 'code',
		diagnostic: 'refused at assertion: got 1, the row expects 41'
	});
	expect(events).toMatchObject([
		{ round: 0, failed: 3, passed: 0, stuck: [], regressed: [], unit },
		{ round: 1, failed: 2, passed: 1, stuck: ['Row b #b', 'Row c #c'], regressed: [] }
	]);
	expect(events[0].failedChecks).toEqual([
		{ name: 'Row a #a', cause: 'code' },
		{ name: 'Row b #b', cause: 'undecided' },
		{ name: 'Row c #c', cause: 'check' }
	]);
	implemented.restore();
	expect(readFileSync(join(cwd, 'src/sum.ts'), 'utf8')).toContain('SECRET');
});

test('with nothing for the code to repair, no round is asked and the first writing is kept', async () => {
	const cwd = checkout([[verdict('a', 'proven'), verdict('b', 'proven')]]);
	// While another unit in flight has a file taken away, it holds no existing code to show.
	const other = await run(cwd, { id: 'cli.config.limit', files: ['src/limit.ts'] });
	const { implemented, requests, events, saved } = await run(cwd);
	expect(requests).toHaveLength(1);
	expect(requests[0].system).not.toMatch(/MARKER-DEPENDENCY|--- src\/limit\.ts/);
	implemented.restore();
	other.implemented.restore();
	expect((await run(cwd)).requests[0].system).toContain('MARKER-DEPENDENCY');
	expect(implemented).toMatchObject({ rounds: 0, undecided: 1 });
	expect(implemented.judged).toEqual({ tester: 2, fallback: [], undecided: ['c'] });
	expect(events).toMatchObject([{ round: 0, failed: 1, failedChecks: [{ cause: 'undecided' }] }]);
	expect(existsSync(join(saved, 'round-0/checks.json'))).toBe(true);
	expect(existsSync(join(saved, 'round-1'))).toBe(false);
});

test('a failed check is scored by its cause and a round tells stuck from regressed', () => {
	expect(['refused', 'timeout', 'contract-defect', 'not-expressible'].map(causeOf)).toEqual([
		'code',
		'code',
		'check',
		'undecided'
	]);
	const outcome = (name: string, cause?: 'code' | 'undecided' | 'check') => ({
		name,
		ok: !cause,
		attempts: 0,
		imports: [],
		body: '',
		diagnostic: cause && 'why ' + name,
		cause
	});
	expect(checkScore([outcome('a'), outcome('b', 'code'), outcome('c', 'undecided')])).toEqual({
		decided: 2,
		decidedPassed: 1,
		passOfDecided: false,
		failedCauses: { code: 1, undecided: 1, check: 0 },
		timedOut: 0
	});
	// A check whose tester run was stopped at the limit twice is a code failure, counted apart too.
	const stopped = { ...outcome('d', 'code'), timedOut: true };
	expect(checkScore([outcome('a'), outcome('b', 'code'), stopped])).toEqual({
		decided: 3,
		decidedPassed: 1,
		passOfDecided: false,
		failedCauses: { code: 2, undecided: 0, check: 0 },
		timedOut: 1
	});
	// A failure with no recorded cause came from a test run: it counts as decided.
	expect(checkScore([{ ok: false }, { ok: true }])).toMatchObject({ decided: 2, decidedPassed: 1 });
	expect(checkScore([outcome('a', 'check')]).passOfDecided).toBeNull();
	expect(checkScore([outcome('a')], 'the file did not load').passOfDecided).toBe(false);
	const saved = mkdtempSync(join(tmpdir(), 'implement-kept-'));
	directories.push(saved);
	const event = keepRound({
		saved,
		cwd: saved,
		files: [],
		round: 2,
		outcomes: [outcome('a', 'code'), outcome('b', 'code'), outcome('c')],
		before: [outcome('a', 'code'), outcome('b'), outcome('c', 'code')]
	});
	expect(event).toMatchObject({ round: 2, failed: 2, passed: 1, stuck: ['a'], regressed: ['b'] });
	expect(event.kept).toBe(join(saved, 'round-2'));
});
