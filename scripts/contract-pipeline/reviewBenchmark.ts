// @harness-uid u_h2cj5iwl23
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { auditEvidence } from './auditBenchmarkEvidence';
import type { BenchmarkAuditReport, Draft } from './pipeline.types';

const exec = promisify(execFile);
const benchmark = z.object({
	item: z.string(),
	sourceCommit: z.string().regex(/^[0-9a-f]{40,64}$/),
	units: z.array(z.string()).nonempty(),
	verificationFiles: z.record(z.string(), z.array(z.string())).optional()
});

export async function reviewBenchmark(
	directory: string,
	timedReport: string,
	retryFailed: boolean = false
): Promise<void> {
	const out = resolve(directory);
	const finished = await readJson(timedReport);
	if (!Number.isFinite(finished.endToEndSeconds))
		throw new Error('Wait for the timed benchmark and combined checks to finish.');
	const output = join(out, 'opus-review.json');
	const prior: BenchmarkAuditReport | undefined = retryFailed ? await readJson(output) : undefined;
	const pending = prior && new Set(prior.errors.flatMap((batch) => batch.units));
	if (pending && !pending.size) return;
	const started = prior ? Date.parse(prior.startedAt) : Date.now();
	const { run, rows } = await loadAuditRows(out, timedReport, pending);
	const current = await auditEvidence(process.cwd(), rows, retryFailed ? 1 : 5);
	const reviews = {
		reviews: [...(prior?.reviews ?? []), ...current.reviews],
		costUsd: (prior?.costUsd ?? 0) + current.costUsd,
		receipts: [...(prior?.receipts ?? []), ...current.receipts],
		errors: current.errors,
		unmeteredCalls: (prior?.unmeteredCalls ?? prior?.errors.length ?? 0) + current.errors.length
	};
	await writeFile(
		retryFailed ? output + '.retry' : output,
		JSON.stringify(
			{
				startedAt: new Date(started).toISOString(),
				durationMs: Date.now() - started,
				requested: run.units.length,
				costPerModuleUsd: reviews.costUsd / run.units.length,
				...reviews
			},
			null,
			2
		) + '\n',
		{ mode: 0o600, flag: 'wx' }
	);
	if (retryFailed) await rename(output + '.retry', output);
	if (reviews.errors.length) process.exitCode = 1;
}

function taskRound(id: string): number {
	return id.endsWith('.sonnet') ? 2 : id.endsWith('.contract-fix') ? 1 : 0;
}

async function loadAuditRows(out: string, timedReport: string, pending?: ReadonlySet<string>) {
	const run = benchmark.parse(await readJson(join(out, 'run.json')));
	const feature = z.object({ id: z.string() }).parse(await readJson(join(out, 'feature.json')));
	const byUnit = new Map(
		(await new ModuleTaskService(process.cwd()).list()).tasks
			.filter((task) => task.feature.id === feature.id && task.sourceCommit === run.sourceCommit)
			.sort((a, b) => taskRound(a.id) - taskRound(b.id))
			.map((task) => [task.module.id, task])
	);
	const plan = await readJson(join(out, 'module-map.json')).catch(() => ({ modules: [] }));
	const files = new Map<string, string[]>(
		(plan.modules as Array<{ id: string; files: string[] }>).map((unit) => [unit.id, unit.files])
	);
	const checkFile = await readJson(join(resolve(timedReport, '..'), 'combined-check.json'));
	const checkStatuses = new Map<string, string>(
		(checkFile.testResults as Array<{ name: string; status: string }>).map((test) => [
			test.name,
			test.status
		])
	);
	const rows = await Promise.all(
		run.units
			.filter((id) => !pending || pending.has(id))
			.map((id) =>
				loadEvidence(
					{ out, id, sourceCommit: run.sourceCommit, files: files.get(id) ?? [] },
					byUnit.get(id),
					{
						paths: run.verificationFiles?.[id] ?? [],
						combined: (run.verificationFiles?.[id] ?? []).map((path) =>
							checkStatuses.get(resolve(path))
						)
					}
				)
			)
	);
	return { run, rows };
}

async function loadEvidence(
	unit: { out: string; id: string; sourceCommit: string; files: string[] },
	task: ModuleTask | undefined,
	checks: { paths: string[]; combined: Array<string | undefined> }
) {
	const round = task?.id.replace(/\.sonnet$/, '').endsWith('.contract-fix') ? '3.' : '2.';
	const draft = await readJson(join(unit.out, 'drafts', round + unit.id + '.json')).catch(
		() => null
	);
	const result = task?.result;
	if (!unit.files.length) {
		const unitManifest = JSON.parse(
			await gitText(unit.sourceCommit + ':specification/units/' + unit.id + '.json')
		);
		unit.files = unitManifest.owns.source;
	}
	const original = await Promise.all(
		unit.files.map(async (path) => ({
			path,
			source: await gitText(unit.sourceCommit + ':' + path)
		}))
	);
	const assignedSource = new Set(unit.files);
	const changes = (result?.changedFiles ?? []).filter((path) => assignedSource.has(path));
	const checkpoint = result?.checkpointCommit;
	const verification = await Promise.all(
		checks.paths.map(async (path) => {
			const content = await gitText((checkpoint ?? unit.sourceCommit) + ':' + path);
			return { path, content: content.slice(0, 32_000), truncated: content.length > 32_000 };
		})
	);
	const built =
		checkpoint && changes.length
			? await gitText(
					'diff',
					'--no-ext-diff',
					'--no-textconv',
					unit.sourceCommit,
					checkpoint,
					'--',
					...changes
				)
			: '';
	return {
		id: unit.id,
		contract: draft,
		assertionTable: (draft as Draft | null)?.exampleTests.map((row, index) => ({
			state: row.state,
			kind: row.kind,
			subject: row.subject,
			testName: `h12bs4 contract ${row.state} #${row.caseId ?? index + 1}`,
			call: row.call,
			fixture: row.arrange,
			expected: row.assert,
			structuredExpected: row.evidence
		})),
		original,
		actualSourceDelta: built,
		buildStatus: task?.status ?? 'missing',
		buildError: result?.error,
		changedFiles: result?.changedFiles ?? [],
		nativeChecks: result?.checkRounds?.map((round) => round),
		executionEvidence: await loadExecutionEvidence(result?.worktree, checkpoint),
		checkpoint,
		verification,
		checks
	};
}

async function loadExecutionEvidence(worktree?: string, checkpoint?: string) {
	if (!worktree || !checkpoint) return;
	const evidence = await readJson(join(worktree, '.cache/harness/h12bs4-test-evidence.json')).catch(
		() => undefined
	);
	if (!evidence?.hashes || !evidence.sourceEvidence?.length) return;
	for (const [path, expected] of Object.entries(evidence.hashes)) {
		const content = await gitText(checkpoint + ':' + path).catch(() => undefined);
		if (content === undefined || createHash('sha256').update(content).digest('hex') !== expected)
			return;
	}
	return evidence;
}

async function gitText(...arg: string[]) {
	const args = arg.length === 1 ? ['show', arg[0]] : arg;
	return (await exec('git', args, { maxBuffer: 2_000_000 })).stdout;
}

async function readJson(file: string) {
	return JSON.parse(await readFile(file, 'utf8'));
}

if (import.meta.main) {
	const [out, report, option] = process.argv.slice(2);
	if (!out || !report || (option && option !== '--retry-failed')) {
		console.error(
			'Usage: bun reviewBenchmark.ts <pipeline-output> <timed-report.json> [--retry-failed]'
		);
		process.exitCode = 1;
	} else
		void reviewBenchmark(out, report, option === '--retry-failed').catch((error: unknown) => {
			console.error(error instanceof Error ? error.message : 'Opus benchmark review failed.');
			process.exitCode = 1;
		});
}
