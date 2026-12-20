// @harness-uid u_hnfeo3mve5
import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FactoryJsonRecord, FactoryStepFn } from './factoryBuild.types';

const SAFE_PART_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

function badRequest(message: string): never {
	throw Object.assign(new Error(`E_BAD_ACTION_REQUEST: ${message}`), {
		code: 'E_BAD_ACTION_REQUEST'
	});
}

function parseParts(raw: unknown): string[] {
	if (!Array.isArray(raw) || raw.length === 0) {
		badRequest('registry:update requires a non-empty parts list');
	}
	const parts: string[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'string') badRequest('registry:update part names must be strings');
		const trimmed = entry.trim();
		if (!SAFE_PART_RE.test(trimmed) || trimmed.includes('..')) {
			badRequest(`Invalid registry part name: ${trimmed || '(empty)'}`);
		}
		if (!parts.includes(trimmed)) parts.push(trimmed);
	}
	return parts;
}

/** Validate landed UI parts and record the registry update inside the run output directory. */
export function updateUiRegistry(
	_root: string,
	request: FactoryJsonRecord,
	outDir?: string
): FactoryJsonRecord {
	const parts = parseParts(request.parts);
	if (outDir && isAbsolute(outDir)) {
		mkdirSync(outDir, { recursive: true });
		if (lstatSync(outDir).isSymbolicLink()) badRequest('Invalid run output directory');
		const recordPath = join(outDir, 'registry-update.json');
		writeFileSync(
			recordPath,
			JSON.stringify({ parts, updated: parts.length, updatedAt: new Date().toISOString() }, null, 2)
		);
	}
	return { ok: true, updated: parts.length, parts };
}

const record = z.record(z.string(), z.unknown());
const row = z.looseObject({ part: z.string().min(1), target: z.string().min(1) });
const reviewed = row.extend({ testerPassed: z.literal(true), eyeReviewPassed: z.literal(true) });

function checkedWave(input: FactoryJsonRecord) {
	const tests = record.parse(input['module-test-result']);
	const source = z.string().parse(input['ui-part-code']);
	const rows = z.array(row).nonempty().parse(input['judge-rows']);
	const review = record.parse(input['part-review-result']);
	const results = z.array(reviewed).parse(review.results);
	const paths = [...new Set(rows.map((r) => r.target))];
	const parts = rows.map((r) => r.part);
	if (
		tests.ok !== true ||
		tests.passed !== true ||
		tests.codeSha256 !== createHash('sha256').update(source).digest('hex') ||
		!isDeepStrictEqual(tests.paths, paths) ||
		!isDeepStrictEqual(tests.parts, parts) ||
		results.length !== rows.length ||
		rows.some(({ part, target }) => !results.some((r) => r.part === part && r.target === target))
	)
		badRequest('Reviewed parts must match the tested UI files');
	return { paths, parts, review, results };
}

function landWave(fn: FactoryStepFn): FactoryStepFn {
	return async (input, deps) => {
		const { paths, parts, review, results } = checkedWave(input);
		const ordered = parts.map((part) => results.find((r) => r.part === part));
		const output = record.parse(
			await fn({ ...input, 'part-review-result': { ...review, results: ordered } }, deps)
		);
		const landed = record.parse(output['landed-parts']);
		if (landed.target !== paths[0] || !isDeepStrictEqual(landed.parts, parts))
			badRequest('Landed UI parts differ from review');
		return { ...output, 'landed-parts': { ...landed, paths } };
	};
}

function checkBenchmark(input: FactoryJsonRecord) {
	if (input['benchmark-result'] === undefined) return;
	const bench = record.parse(input['benchmark-result']);
	const inner = bench.benchmark ? record.parse(bench.benchmark) : bench;
	if (bench.ok === false || bench.passed === false || inner.passed !== true) {
		throw Object.assign(new Error('BENCHMARK_BUDGET_EXCEEDED: benchmark gate did not pass'), {
			code: 'BENCHMARK_BUDGET_EXCEEDED'
		});
	}
}

// TestFactory checks actual file paths. The final receipt names the original build target.
function finishBuild(fn: FactoryStepFn): FactoryStepFn {
	return async (input, deps) => {
		checkBenchmark(input);
		const initial = record.parse(input['initial-receipt']);
		const landed = record.parse(input['landed-parts']);
		const tests = record.parse(input['module-test-result']);
		const factory = record.parse(input['test-factory-result']);
		const target = z.string().min(1).parse(initial.target);
		const paths = z.array(z.string().min(1)).nonempty().parse(tests.paths);
		if (
			landed.target !== paths[0] ||
			!isDeepStrictEqual(landed.paths, paths) ||
			landed.branch !== initial.branch ||
			target !== input.target ||
			(target !== landed.target && !['component', 'page', 'feature'].includes(target)) ||
			!tests.codeSha256 ||
			factory.codeSha256 !== tests.codeSha256
		)
			badRequest('Final UI target differs from tested files');
		return fn({ ...input, 'landed-parts': { ...landed, target } }, deps);
	};
}

export function bindUiDelivery(operation: string, fn: FactoryStepFn): FactoryStepFn {
	if (operation === 'UIBuildFactory/land-wave') return landWave(fn);
	if (operation === 'UIBuildFactory/finish-build') return finishBuild(fn);
	return fn;
}
