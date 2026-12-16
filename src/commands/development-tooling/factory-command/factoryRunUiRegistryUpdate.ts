import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { readBuildReceipt } from './factoryRunEffects';

const registryProof = Symbol('UI registry update');
const consumed = new WeakSet<object>();
const registryFile = 'component-registry.json';

function fail(message: string, code = 'MODULE_UNIT_TESTS_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function rowsOf(value: unknown): FactoryJsonRecord[] {
	if (!Array.isArray(value) || !value.length) fail('Expected evidence for the generated source');
	return value as FactoryJsonRecord[];
}

function testedModule(inputs: FactoryJsonRecord) {
	const source = inputs['ui-part-code'];
	const item = inputs.item;
	const tests = inputs['module-test-result'] as FactoryJsonRecord | undefined;
	if (!tests) fail('Expected evidence for the generated source');
	const shaped =
		tests.factory === 'ModuleUnitTestFactory' &&
		tests.status === 'passed' &&
		tests.passed === true &&
		tests.ok === true &&
		tests.costUsd === 0 &&
		tests.paidCalls === 0;
	if (typeof source !== 'string' || typeof item !== 'string' || !shaped)
		fail('Expected evidence for the generated source');
	return { source, item, tests };
}

function matchingRows(source: string, tests: FactoryJsonRecord, rows: FactoryJsonRecord[]) {
	const matches =
		tests.codeSha256 === createHash('sha256').update(source).digest('hex') &&
		typeof tests.planSha256 === 'string' &&
		rows.every((row) => row.planSha256 === tests.planSha256) &&
		isDeepStrictEqual(
			tests.parts,
			rows.map((row) => row.part)
		) &&
		isDeepStrictEqual(tests.paths, [...new Set(rows.map((row) => row.path))]);
	if (!matches) fail('Expected evidence for the generated source');
}

/**
 * Verified landing evidence from this run's bag: the module test result must
 * match the generated bundle digest, the prepared rows, and the pinned plan.
 */
export function uiRegistryEvidence(inputs: FactoryJsonRecord) {
	const { source, item, tests } = testedModule(inputs);
	const rows = rowsOf(inputs['prepared-targets']);
	matchingRows(source, tests, rows);
	const planCommit = inputs.planCommit;
	const parts = tests.parts as string[];
	const paths = tests.paths as string[];
	return {
		item,
		planCommit: typeof planCommit === 'string' ? planCommit : undefined,
		parts,
		paths,
		target: paths[0],
		codeSha256: tests.codeSha256,
		planSha256: tests.planSha256,
		rows: rows.map((row) => ({ part: row.part as string, path: row.path as string }))
	};
}

/** The symbol travels through trusted adapter spreads but cannot come from JSON or a previous run. */
export function bindUiRegistryChild(
	request: FactoryJsonRecord,
	evidence: ReturnType<typeof uiRegistryEvidence>,
	inputs: FactoryJsonRecord
) {
	return { ...request, [registryProof]: { evidence, bundle: inputs['ui-part-code'] } };
}

function checkRegistryFile(path: string) {
	const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
		fail('Invalid component registry');
	const registry = parsed as FactoryJsonRecord;
	const components = registry.components;
	const landed = registry['landed-parts'];
	if (
		!components ||
		typeof components !== 'object' ||
		Array.isArray(components) ||
		!Array.isArray(landed) ||
		landed.some((part) => typeof part !== 'string')
	)
		fail('Invalid component registry');
	return registry;
}

/** Persist the verified parts, paths, and hashes in the landed component registry. */
function persistRegistry(outDir: string, evidence: ReturnType<typeof uiRegistryEvidence>) {
	if (lstatSync(outDir, { throwIfNoEntry: false })?.isSymbolicLink())
		fail('Registry output cannot use symbolic links', 'E_REGISTRY_UPDATE_FAILED');
	mkdirSync(outDir, { recursive: true });
	const file = join(outDir, registryFile);
	if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
		fail('Registry output cannot use symbolic links', 'E_REGISTRY_UPDATE_FAILED');
	const registry = existsSync(file)
		? checkRegistryFile(file)
		: { components: {}, 'landed-parts': [] as string[] };
	const components = registry.components as FactoryJsonRecord;
	for (const row of evidence.rows) {
		components[row.part] = {
			part: row.part,
			path: row.path,
			planSha256: evidence.planSha256,
			codeSha256: evidence.codeSha256,
			item: evidence.item
		};
	}
	const landed = registry['landed-parts'] as string[];
	for (const part of evidence.parts) if (!landed.includes(part)) landed.push(part);
	writeFileSync(file, `${JSON.stringify(registry, null, '\t')}\n`);
}

function checkReceipt(root: string, evidence: ReturnType<typeof uiRegistryEvidence>) {
	const { receipt } = readBuildReceipt(root, { item: evidence.item });
	if (
		(receipt.planSha256 !== undefined && receipt.planSha256 !== evidence.planSha256) ||
		(evidence.planCommit !== undefined &&
			receipt.from !== undefined &&
			receipt.from !== evidence.planCommit) ||
		(Array.isArray(receipt.parts) &&
			receipt.parts.length > 0 &&
			!evidence.parts.every((part) => (receipt.parts as unknown[]).includes(part)))
	)
		fail('Build receipt does not match the tested parts', 'INVALID_BUILD_REQUEST');
}

/**
 * Consume this run's verified module evidence once. A direct host call has no
 * proof and stays unwired; the tested bundle and hashes are rechecked here.
 */
export async function runBoundUiRegistryUpdate(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string
) {
	const proof = (request as Record<symbol, unknown>)[registryProof] as
		| { evidence: ReturnType<typeof uiRegistryEvidence>; bundle: unknown }
		| undefined;
	if (!proof || consumed.has(proof))
		fail('registry:update has no live adapter', 'E_ACTION_NOT_WIRED');
	consumed.add(proof);
	const { evidence, bundle } = proof;
	if (
		typeof bundle !== 'string' ||
		evidence.codeSha256 !== createHash('sha256').update(bundle).digest('hex') ||
		!isDeepStrictEqual(request.parts, evidence.parts)
	)
		fail('registry:update parts do not match the tested parts', 'E_BAD_ACTION_REQUEST');
	if (!outDir) fail('registry:update needs an output directory', 'E_REGISTRY_UPDATE_FAILED');
	checkReceipt(root, evidence);
	persistRegistry(outDir, evidence);
	return {
		ok: true,
		updated: evidence.parts.length,
		target: evidence.target,
		paths: evidence.paths,
		parts: evidence.parts,
		codeSha256: evidence.codeSha256,
		planSha256: evidence.planSha256
	};
}
