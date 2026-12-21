import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { preferredUnitWorkers } from './checkUnitWorkers';
import { mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { UnitJob, Receipt } from './checkUnitProtocol.types';

export function unitThread(root: string) {
	const process = spawn('node', ['scripts/shared-checks/checkUnitVitest.ts'], {
		cwd: root,
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const output = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
	async function read() {
		for (;;) {
			const row = await output.next();
			if (row.done) throw Error('Vitest worker exited');
			if (row.value.startsWith('{')) return JSON.parse(row.value);
		}
	}
	let ready = false;
	let next = read().then((value) => {
		if (!value.ready) throw Error('Vitest failed to start');
		ready = true;
	});
	void next.catch(() => {
		ready = false;
	});
	const run = (ids: string[]) => {
		const request = next.then(async () => {
			process.stdin.write(JSON.stringify(ids) + '\n');
			const result = await read();
			return result.results as Receipt[];
		});
		next = request.then(
			() => {},
			() => {
				ready = false;
			}
		);
		return request;
	};
	return { run, ready: () => ready, close: () => process.stdin.end(), pid: process.pid };
}

interface Suite {
	name: string;
	status: string;
	startTime: number;
	endTime: number;
	assertionResults: { status: string; title: string }[];
}

function readResults(output: string, ok: boolean): Suite[] {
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

export async function nativeVitestArgs(
	fileCount: number,
	env: Record<string, string | undefined> = process.env,
	monitor?: Pick<ResourceQueueService, 'home' | 'snapshot'>
) {
	// Budget two GiB per native worker, including when nested in a managed command.
	const limit = (value: string | undefined, divisor = 1) =>
		value === undefined ? fileCount : Math.max(1, Math.floor(Number(value) / divisor) || 1);
	const cap = Math.min(
		fileCount,
		limit(env.HARNESS_RESOURCE_CPUS),
		limit(env.HARNESS_RESOURCE_UNIT_WORKERS),
		limit(env.HARNESS_RESOURCE_MEMORY_MIB, 2048)
	);
	const workers =
		cap <= 1 ? 1 : await preferredUnitWorkers(monitor ?? new ResourceQueueService(), env, cap);
	return ['--maxWorkers=' + workers, '--minWorkers=1'];
}

async function runWorkspace(root: string, workspace: string, jobs: UnitJob[]): Promise<Receipt[]> {
	const dir = mkdtempSync(join(tmpdir(), 'harness-readers-'));
	const output = join(dir, 'results.json');
	try {
		const files = jobs.map((job) => join(root, job.testFile!));
		const args = [
			join(root, 'node_modules/vitest/vitest.mjs'),
			'run',
			...(await nativeVitestArgs(files.length)),
			'--no-cache',
			'--reporter=json',
			'--outputFile=' + output,
			...files
		];
		const ok = await promisify(execFile)('node', args, {
			cwd: join(root, workspace),
			timeout: 600000,
			maxBuffer: 8 * 1024 * 1024
		}).then(
			() => true,
			() => false
		);
		const suites = new Map(readResults(output, ok).map((s) => [s.name, s]));
		return jobs.map((job, i) => {
			const suite = suites.get(files[i]!);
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
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// Keep each workspace's Vitest config and bound memory independently of browser workers.
export async function runVitestFiles(root: string, jobs: UnitJob[]) {
	const groups = new Map<string, UnitJob[]>();
	for (const job of jobs) {
		const workspace = job.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
		const batch = groups.get(workspace) ?? [];
		batch.push(job);
		groups.set(workspace, batch);
	}
	const rows: Receipt[] = [];
	for (const [workspace, batch] of groups)
		rows.push(...(await runWorkspace(realpathSync(root), workspace, batch)));
	return rows;
}
