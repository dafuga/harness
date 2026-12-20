// @harness-uid u_kw7hf3onif
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type {
	BenchmarkInvocationRecord,
	BenchmarkMeasurementRequestV1,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1
} from './buildBenchmark.types';
import {
	pageHistoryDirectory,
	readNewHistoryBundle,
	snapshotHistoryFiles,
	type HistoryBundleResult
} from './buildBenchmarkHistory';
import { benchmarkTelemetryV1Schema } from './buildBenchmarkTelemetry';

const execFileAsync = promisify(execFile);

export type IsolatedCliExecutor = (opts: {
	cwd: string;
	cliEntry: string;
	args: string[];
	env: Record<string, string | undefined>;
}) => Promise<void>;

function badRequest(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

/** Strictly validate telemetry against the requested build commit, pageId, and isolation flag. */
export function validateTelemetryForRequest(raw: unknown, req: BenchmarkMeasurementRequestV1) {
	const parsed = benchmarkTelemetryV1Schema.safeParse(raw);
	if (!parsed.success) badRequest('Invalid isolated TestFactory telemetry payload');
	if (parsed.data.commit !== req.commit) {
		badRequest('Telemetry commit does not match build revision');
	}
	if (parsed.data.pageId !== req.pageId) {
		badRequest('Telemetry pageId does not match requested page');
	}
	return {
		source: 'test-factory' as const,
		pageMetrics: parsed.data.pageMetrics ?? {},
		modules: parsed.data.modules,
		calls: parsed.data.calls ?? [],
		device: parsed.data.device ?? req.device
	};
}

export function writeBenchmarkJson(outDir: string | undefined, file: string, data: unknown): void {
	if (!outDir || !isAbsolute(outDir)) return;
	mkdirSync(outDir, { recursive: true });
	if (lstatSync(outDir).isSymbolicLink()) badRequest('Invalid benchmark output directory');
	writeFileSync(join(outDir, file), JSON.stringify(data, null, 2) + '\n');
}

function gitRun(cwd: string, args: string[]): { status: number; stdout: string } {
	try {
		const stdout = execFileSync('git', ['--no-replace-objects', ...args], {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 15_000,
			env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' }
		});
		return { status: 0, stdout: stdout.trim() };
	} catch (err) {
		const status = (err as { status?: unknown } | null)?.status;
		return { status: typeof status === 'number' ? status : 1, stdout: '' };
	}
}

/**
 * PR #2696 only measures `HEAD` of a clean checkout. Ensure `harness test e2e` executes in a
 * clean checkout pinned strictly to the generated build revision `commit` (never `planCommit`).
 */
export function prepareCleanRevisionCheckout(
	root: string,
	commit: string
): { cwd: string; cleanup: () => void } {
	const verified = gitRun(root, ['rev-parse', '--verify', `${commit}^{commit}`]);
	if (verified.status !== 0 || verified.stdout !== commit) {
		badRequest('Generated build revision is not present locally');
	}
	const head = gitRun(root, ['rev-parse', '--verify', 'HEAD']);
	const clean = gitRun(root, ['diff', '--quiet', 'HEAD', '--']).status === 0;
	if (head.status === 0 && head.stdout === commit && clean) {
		return { cwd: root, cleanup: () => {} };
	}
	const dir = mkdtempSync(join(tmpdir(), 'harness-bench-rev-'));
	const added = gitRun(root, ['worktree', 'add', '--detach', dir, commit]);
	if (added.status !== 0) {
		rmSync(dir, { recursive: true, force: true });
		badRequest('Could not check out generated build revision in detached worktree');
	}
	const checkHead = gitRun(dir, ['rev-parse', '--verify', 'HEAD']);
	const checkClean = gitRun(dir, ['diff', '--quiet', 'HEAD', '--']).status === 0;
	if (checkHead.status !== 0 || checkHead.stdout !== commit || !checkClean) {
		gitRun(root, ['worktree', 'remove', '--force', dir]);
		rmSync(dir, { recursive: true, force: true });
		badRequest('Detached benchmark checkout did not match generated build revision');
	}
	return {
		cwd: dir,
		cleanup: () => {
			gitRun(root, ['worktree', 'remove', '--force', dir]);
			rmSync(dir, { recursive: true, force: true });
		}
	};
}

export async function runPageSpeedSuite(
	root: string,
	req: BenchmarkMeasurementRequestV1,
	command: string[],
	opts?: { historyDir?: string; execCli?: IsolatedCliExecutor }
): Promise<{
	exitCode: number;
	durationMs: number;
	reason?: string;
	bundle: HistoryBundleResult;
	historyFiles: string[];
	revisionVerified: boolean;
}> {
	const historyDir = opts?.historyDir ?? pageHistoryDirectory();
	const before = snapshotHistoryFiles(historyDir);
	const checkout = prepareCleanRevisionCheckout(root, req.commit);
	const startedAt = performance.now();
	let exitCode = 0;
	let reason: string | undefined;
	try {
		const candidate = resolve(checkout.cwd, 'src/index.ts');
		const cliEntry = existsSync(candidate) ? candidate : resolve(root, 'src/index.ts');
		const env: Record<string, string | undefined> = {
			PATH: process.env.PATH,
			HOME: process.env.HOME
		};
		const args = command.slice(1);
		if (opts?.execCli) {
			await opts.execCli({ cwd: checkout.cwd, cliEntry, args, env });
		} else {
			await execFileAsync(process.execPath, [cliEntry, ...args], {
				cwd: checkout.cwd,
				timeout: 900_000,
				env
			});
		}
	} catch (err) {
		const code = (err as { code?: unknown } | null)?.code;
		exitCode = typeof code === 'number' ? code : 1;
		reason = 'ISOLATED_TEST_FACTORY_FAILED';
	} finally {
		checkout.cleanup();
	}
	const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
	const device = req.device === 'build' ? undefined : req.device;
	const { bundle, historyFiles } = readNewHistoryBundle(historyDir, before, {
		commit: req.commit,
		pageId: req.pageId,
		suite: req.suite,
		device,
		modules: req.modules
	});
	return { exitCode, durationMs, reason, bundle, historyFiles, revisionVerified: true };
}

export function unmeasuredOutcome(
	device: BuildBenchmarkResultV1['device'],
	invocation: BenchmarkInvocationRecord
) {
	return {
		source: 'unmeasured' as const,
		pageMetrics: {},
		modules: [] as BuildBenchmarkModuleInput[],
		calls: [],
		device,
		invocation
	};
}
