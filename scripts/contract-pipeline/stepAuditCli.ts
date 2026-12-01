// @harness-uid u_h2cj5iwl23
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { auditEvidence } from './auditBenchmarkEvidence';
import type { Draft } from './pipeline.types';
import map from '../h12bs4-pilot-test-map.json';

type TaskInput = {
	module: string;
	verificationFiles: string[];
	wantedContract: { check?: { argv: string[] } };
	check?: { argv: string[] };
};
type Rule = { sources: string[] };

/**
 * Rig: put step-built units in front of the same strict Opus audit the timed run uses. Each unit's
 * unchanged declared check runs first; its recorded execution evidence goes to the auditor. Usage:
 * bun scripts/contract-pipeline/stepAuditCli.ts <tasks-directory> <drafts-directory> <output-directory> <unit...>
 */
export async function runStepAuditCommand(argv: string[] = process.argv.slice(2)): Promise<void> {
	const [tasksDirectory, draftsDirectory, outDirectory, ...units] = argv;
	if (!tasksDirectory || !draftsDirectory || !outDirectory || !units.length)
		throw new Error('Usage: stepAuditCli.ts <tasks> <drafts> <output> <unit...>');
	const cwd = process.cwd();
	const out = resolve(outDirectory);
	const inputs = new Map<string, TaskInput>();
	for (const name of await readdir(resolve(tasksDirectory))) {
		if (!name.endsWith('.json')) continue;
		const input = JSON.parse(await readFile(join(tasksDirectory, name), 'utf8')) as TaskInput;
		inputs.set(input.module, input);
	}
	const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd }).toString().trim();
	const rows = [];
	for (const unit of units) {
		const input = inputs.get(unit);
		if (!input) throw new Error('No locked task input for ' + unit);
		rows.push(await auditRow(cwd, out, resolve(draftsDirectory), input, head));
	}
	const started = Date.now();
	const audit = await auditEvidence(cwd, rows, 5);
	const report = {
		startedAt: new Date(started).toISOString(),
		durationMs: Date.now() - started,
		requested: units.length,
		costPerModuleUsd: audit.costUsd / units.length,
		native: Object.fromEntries(rows.map((row) => [row.id, row.checks.combined])),
		...audit
	};
	await writeFile(join(out, 'opus-review.json'), JSON.stringify(report, null, 2) + '\n');
	for (const review of audit.reviews) console.log(JSON.stringify(review));
	if (audit.errors.length) process.exitCode = 1;
}

async function auditRow(cwd: string, out: string, drafts: string, input: TaskInput, head: string) {
	const id = input.module;
	const draft = await readDraft(drafts, id);
	const check = declaredCheck(cwd, out, input);
	const evidence = join(cwd, '.cache/harness/h12bs4-test-evidence.json');
	const sources = (map as Record<string, Rule>)[input.verificationFiles[0]]?.sources ?? [];
	const read = async (path: string) =>
		(await readFile(resolve(cwd, path), 'utf8')).slice(0, 32_000);
	return {
		id,
		contract: draft,
		assertionTable: draft?.exampleTests.map((row, index) => ({
			state: row.state,
			kind: row.kind,
			subject: row.subject,
			testName: `h12bs4 contract ${row.state} #${row.caseId ?? index + 1}`,
			call: row.call,
			fixture: row.arrange,
			expected: row.assert,
			structuredExpected: row.evidence
		})),
		original: await Promise.all(
			sources
				.filter((path) => existsSync(resolve(cwd, path)))
				.map(async (path) => ({ path, source: await read(path) }))
		),
		actualSourceDelta: '',
		buildStatus: check.exitCode === 0 ? 'review' : 'failed',
		changedFiles: [input.verificationFiles.at(-1)],
		nativeChecks: [{ argv: check.argv, exitCode: check.exitCode, output: check.tail }],
		executionEvidence:
			check.exitCode === 0 ? JSON.parse(await readFile(evidence, 'utf8')) : undefined,
		checkpoint: head + '+step-build',
		verification: await Promise.all(
			input.verificationFiles.map(async (path) => ({ path, content: await read(path) }))
		),
		checks: {
			paths: input.verificationFiles,
			combined: input.verificationFiles.map(() => (check.exitCode === 0 ? 'passed' : 'failed'))
		}
	};
}

async function readDraft(drafts: string, id: string): Promise<Draft | null> {
	for (const round of ['3.', '2.']) {
		const file = join(drafts, round + id + '.json');
		if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8')) as Draft;
	}
	return null;
}

function declaredCheck(cwd: string, out: string, input: TaskInput) {
	const argv = (input.wantedContract.check ?? input.check)?.argv;
	if (!argv) throw new Error('The task input declares no check for ' + input.module);
	const child = Bun.spawnSync(argv, {
		cwd,
		env: {
			...process.env,
			HARNESS_COMPLETION_LCOV: join(out, 'coverage', input.module, 'lcov.info')
		},
		stdout: 'pipe',
		stderr: 'pipe'
	});
	const tail = (child.stdout.toString() + '\n' + child.stderr.toString()).slice(-1_500);
	return { argv, exitCode: child.exitCode, tail };
}

if (import.meta.main)
	void runStepAuditCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Step audit failed.');
		process.exitCode = 1;
	});
