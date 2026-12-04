// @harness-uid u_jahe2vdi6b
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { FailureStage, LockedRow, RowShadowResult, ShadowVerdict } from './shadowTypes';
import { ownedSource, readJsonPath, typeCheckSchema } from './typeCheckSpec';
import type { TypeCheckSpec } from './typeCheckSpec.types';
import { compileProof } from './typeProgram';
import { buildValueProof, judgeValueProof } from './typeValueProof';
import type { Ctx } from './typeCompileProof.types';

export function typeRes(
	ctx: Ctx,
	verdict: ShadowVerdict,
	reason: string,
	stage?: FailureStage
): RowShadowResult {
	return { ...ctx, lane: 'node', verdict, ...(stage ? { stage } : {}), reason };
}

export function isTypeOnlyModule(sourceFiles: string[]): boolean {
	if (sourceFiles.length === 0) return false;
	for (const file of sourceFiles) {
		if (!file.endsWith('.types.ts')) return false;
		const text = readFileSync(file, 'utf8');
		if (/^\s*export\s+(?:async\s+)?(?:const|let|var|function|class|enum|default)\b/m.test(text)) {
			return false;
		}
	}
	return true;
}

/** Contract-level problems found from the row data alone, before compiling anything. */
function rowDefect(ctx: Ctx, row: LockedRow, spec: TypeCheckSpec): RowShadowResult | null {
	if (!('type' in spec)) return null;
	if (spec.read && !spec.compiles) {
		return typeRes(
			ctx,
			'contract-defect',
			'A compiles:false row cannot read values.',
			'bind/setup'
		);
	}
	for (const entry of spec.read ?? []) {
		const found = readJsonPath(spec.value, entry.path);
		if (!found.found || !isDeepStrictEqual(found.value, entry.equals)) {
			const reason = `typeCheck.read ${entry.path} does not equal ${JSON.stringify(entry.equals)} in typeCheck.value.`;
			return typeRes(ctx, 'contract-defect', reason, 'bind/setup');
		}
	}
	// What the row observes: the read values, or else whether the value compiles.
	const observed = spec.read ? spec.read.map((entry) => entry.equals) : [spec.compiles];
	const values = row.evidence?.values;
	if (Array.isArray(values) && values.length > 0 && !isDeepStrictEqual(values, observed)) {
		const reason = `typeCheck observes ${JSON.stringify(observed)} but evidence.values are ${JSON.stringify(values)}.`;
		return typeRes(ctx, 'contract-defect', reason, 'bind/setup');
	}
	return null;
}

function parseSpec(ctx: Ctx, row: LockedRow): TypeCheckSpec | RowShadowResult {
	const raw = row.typeCheck;
	if (raw === undefined || raw === null) {
		return typeRes(ctx, 'not-expressible', 'type row has no typeCheck data');
	}
	const parsed = typeCheckSchema.safeParse(raw);
	if (!parsed.success) {
		const reason = `typeCheck is malformed: ${parsed.error.issues.map((i) => i.message).join('; ')}`;
		return typeRes(ctx, 'contract-defect', reason, 'bind/setup');
	}
	const throws = row.evidence?.throws;
	if (throws !== undefined && throws !== null && throws !== false) {
		return typeRes(ctx, 'not-expressible', 'A type row cannot expect a thrown error.');
	}
	return parsed.data;
}

function judgeExports(
	ctx: Ctx,
	spec: Extract<TypeCheckSpec, { valueExports: string[] }>,
	actual: string[]
): RowShadowResult {
	const expected = [...spec.valueExports].sort();
	if (isDeepStrictEqual(actual, expected)) {
		const reason = `compile-proof: ${spec.file} has exactly the runtime exports ${JSON.stringify(expected)}.`;
		return typeRes(ctx, 'proven', reason);
	}
	const reason = `Runtime exports ${JSON.stringify(actual)} differ from locked ${JSON.stringify(expected)}.`;
	return typeRes(ctx, 'refused', reason, 'assertion');
}

/**
 * Decides a type row from its `typeCheck` data only (free text is never read). Accepts every
 * source file the unit owns; any compile error in those files refuses the row.
 */
export async function proveTypeOnlyRow(
	unitId: string,
	row: LockedRow,
	unitSources: string | string[]
): Promise<RowShadowResult> {
	const sources = Array.isArray(unitSources) ? unitSources : [unitSources];
	const ctx = { unitId, caseId: row.caseId ?? 'unnamed' };
	const spec = parseSpec(ctx, row);
	if ('verdict' in spec) return spec;
	const typeFile = ownedSource(sources, spec.file);
	if (!typeFile) {
		const reason = `typeCheck.file ${spec.file} is not a source file owned by ${unitId}.`;
		return typeRes(ctx, 'contract-defect', reason, 'bind/setup');
	}
	const defect = rowDefect(ctx, row, spec);
	if (defect) return defect;
	const proof = buildValueProof('type' in spec ? spec : null);
	const compiled = compileProof(sources, typeFile, proof.lines);
	if (compiled.sourceErrors.length > 0) {
		const reason = `Unit source does not compile: ${compiled.sourceErrors.slice(0, 3).join(' | ')}`;
		return typeRes(ctx, 'refused', reason, 'bind/setup');
	}
	if ('valueExports' in spec) return judgeExports(ctx, spec, compiled.valueExports);
	if (!compiled.exportedTypes.has(spec.type)) {
		const reason = `Named type "${spec.type}" is not exported by ${spec.file}.`;
		return typeRes(ctx, 'refused', reason, 'bind/setup');
	}
	return judgeValueProof(ctx, spec, proof, compiled.proofLineErrors);
}
