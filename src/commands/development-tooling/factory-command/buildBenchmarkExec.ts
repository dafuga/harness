// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type {
	BenchmarkInvocationRecord,
	BenchmarkMeasurementRequestV1,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';
import { benchmarkTelemetryV1Schema, readJsonNoSymlink } from './buildBenchmarkTelemetry';

const execFileAsync = promisify(execFile);

export type BenchmarkHistoryReader = (
	historyPath: string,
	match: { commit: string | null; pageId: string; device?: E2eHistoryRowV1['device'] }
) => { metrics: BuildTargetMetrics; matchedRows: number } | null;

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

export function readBenchmarkOutEvidence(
	outDir: string | undefined,
	req: BenchmarkMeasurementRequestV1,
	readHistory?: BenchmarkHistoryReader
) {
	if (!outDir || !isAbsolute(outDir)) return null;
	const telemetryFile = join(outDir, 'benchmark-telemetry.json');
	if (existsSync(telemetryFile)) {
		return validateTelemetryForRequest(readJsonNoSymlink(telemetryFile, 'telemetry file'), req);
	}
	const historyFile = join(outDir, 'e2e-history.jsonl');
	if (!existsSync(historyFile) || !readHistory) return null;
	const device = req.device === 'build' ? undefined : req.device;
	const matched = readHistory(historyFile, { commit: req.commit, pageId: req.pageId, device });
	if (!matched) return null;
	return {
		source: 'history-v1' as const,
		pageMetrics: matched.metrics,
		modules: [] as BuildBenchmarkModuleInput[],
		calls: matched.metrics.calls,
		device: req.device
	};
}

export async function execIsolatedHarnessTest(
	root: string,
	req: BenchmarkMeasurementRequestV1,
	command: string[],
	outDir?: string
) {
	const startedAt = performance.now();
	const env = {
		PATH: process.env.PATH,
		HOME: process.env.HOME,
		HARNESS_TEST_COMMIT: req.commit,
		HARNESS_TEST_PAGE_ID: req.pageId,
		HARNESS_TEST_MODULES: JSON.stringify(req.modules.map((m) => m.targetId)),
		...(outDir && isAbsolute(outDir) ? { HARNESS_TEST_OUTPUT: outDir } : {})
	};
	try {
		await execFileAsync(process.execPath, [resolve(root, 'src/index.ts'), ...command.slice(1)], {
			cwd: root,
			timeout: 900_000,
			env
		});
		const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
		return { exitCode: 0, durationMs, reason: undefined };
	} catch (err) {
		const code = (err as { code?: unknown } | null)?.code;
		const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
		return {
			exitCode: typeof code === 'number' ? code : 1,
			durationMs,
			reason: 'ISOLATED_TEST_FACTORY_FAILED'
		};
	}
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
