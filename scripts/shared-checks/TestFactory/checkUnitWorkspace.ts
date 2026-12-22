import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeVitestArgs, runNativeBatch } from '../checkUnitThread';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import type { Suite } from './checkUnitWorkspace.types';
import { reportGroup, saveRows } from './checkUnitEvents';
import { readsEnvironment, recordReads } from './checkUnitReads';

/** One batch may take ten minutes. A file it left unfinished gets five minutes of its own. */
const defaultLimits = { batchMs: 600000, fileMs: 300000 };

function readReport(output: string, ok: boolean): Suite[] {
	try {
		const report = JSON.parse(readFileSync(output, 'utf8'));
		const suites: Suite[] = report.testResults;
		if (
			!Array.isArray(suites) ||
			report.numUnhandledErrors ||
			(!ok && !suites.some((s) => s.status === 'failed'))
		)
			return [];
		return suites;
	} catch {
		return [];
	}
}

/** Files that finished before the batch was stopped. A half-written last line is dropped. */
function readFinished(path: string): Suite[] {
	try {
		return readFileSync(path, 'utf8')
			.split('\n')
			.slice(0, -1)
			.map((line) => JSON.parse(line) as Suite);
	} catch {
		return [];
	}
}

function receipt(job: UnitJob, suite: Suite | undefined): Receipt {
	const failed = suite?.assertionResults.find((a) => a.status === 'failed');
	const passed =
		suite?.status === 'passed' &&
		!failed &&
		suite.assertionResults.some((a) => a.status === 'passed');
	return {
		id: job.id,
		elapsedMs: suite ? Math.max(0, suite.endTime - suite.startTime) : 0,
		error: passed ? undefined : 'Vitest failed: ' + (failed?.title ?? job.testFile)
	};
}

async function runBatch(
	root: string,
	workspace: string,
	jobs: UnitJob[],
	options: { cap: number; limitMs: number }
) {
	const watched = new Map(jobs.map((job) => [join(root, job.testFile!), job]));
	const dir = mkdtempSync(join(tmpdir(), 'harness-readers-'));
	const output = join(dir, 'results.json');
	const finished = join(dir, 'finished.jsonl');
	// Each file is readable as soon as it finishes; only the whole group confirms it.
	const publish = () => {
		for (const suite of readFinished(finished)) {
			const job = watched.get(suite.name);
			if (job && watched.delete(suite.name)) saveRows([receipt(job, suite)], false);
		}
	};
	const watcher = setInterval(publish, 1000);
	const reads = join(dir, 'reads');
	mkdirSync(reads);
	try {
		const files = jobs.map((job) => join(root, job.testFile!));
		const workers = await nativeVitestArgs(Math.min(files.length, options.cap));
		const args = [
			join(root, 'node_modules/vitest/vitest.mjs'),
			'run',
			...workers,
			'--no-cache',
			'--reporter=json',
			'--reporter=' + join(import.meta.dirname, 'checkUnitReporter.mjs'),
			'--outputFile=' + output,
			...files
		];
		const env = { HARNESS_FINISHED_FILES: finished, ...readsEnvironment(root, reads) };
		const outcome = await runNativeBatch(join(root, workspace), args, options.limitMs, env);
		const hung = outcome === 'timeout';
		const suites = hung ? readFinished(finished) : readReport(output, outcome === 'passed');
		publish();
		const byName = new Map(suites.map((suite) => [suite.name, suite]));
		const passed = jobs.filter((job) => !receipt(job, byName.get(join(root, job.testFile!))).error);
		recordReads(root, reads, passed);
		const count = workers[0]!.split('=')[1]!;
		return { hung, count, suites: byName };
	} finally {
		clearInterval(watcher);
		rmSync(dir, { recursive: true, force: true });
	}
}

/**
 * Run one workspace's test files. When a file hangs, the finished files keep their results and
 * each unfinished file runs again in a process of its own, so only the hung file is lost.
 */
export async function runWorkspace(
	root: string,
	workspace: string,
	jobs: UnitJob[],
	cap: number,
	limits = defaultLimits
): Promise<Receipt[]> {
	const fileOf = (job: UnitJob) => join(root, job.testFile!);
	const startedAt = performance.now();
	const batch = await runBatch(root, workspace, jobs, { cap, limitMs: limits.batchMs });
	const rows = new Map<UnitJob, Receipt>();
	const left: UnitJob[] = [];
	for (const job of jobs) {
		const suite = batch.suites.get(fileOf(job));
		if (batch.hung && !suite) left.push(job);
		else rows.set(job, receipt(job, suite));
	}
	const alone = async () => {
		for (let job = left.shift(); job; job = left.shift()) {
			const run = await runBatch(root, workspace, [job], { cap: 1, limitMs: limits.fileMs });
			const suite = run.suites.get(fileOf(job));
			const error = `Vitest timed out after ${limits.fileMs / 1000}s: ${job.testFile}`;
			const lost = run.hung && !suite;
			rows.set(job, lost ? { id: job.id, elapsedMs: limits.fileMs, error } : receipt(job, suite));
		}
	};
	const lanes = Math.max(1, Math.min(left.length, cap, 3));
	await Promise.all(Array.from({ length: lanes }, alone));
	const result = jobs.map((job) => rows.get(job)!);
	saveRows(result);
	reportGroup(result, { startedAt, workers: batch.count + ' workers' });
	return result;
}
