// @harness-uid u_2be2urrdbw
import type { RowShadowResult } from './shadowTypes';
import { replaceJsonPath, tsReadExpression } from './typeCheckSpec';
import type { ValueTypeCheck } from './typeCheckSpec.types';
import type { Ctx, Role, RoleFacts, ValueProof } from './typeValueProof.types';

const WRONG = '__HARNESS_WRONG_FIELD_7f3a__';

/** Builds the proof file: one checked statement per line, each line with a known role. */
export function buildValueProof(spec: ValueTypeCheck | null): ValueProof {
	if (!spec) return { lines: () => ['export {};'], roles: [{ kind: 'scaffold' }] };
	const target = `__T.${spec.type}`;
	const body: Array<[Role, string]> = [
		[{ kind: 'ok' }, `export const __ok: ${target} = ${JSON.stringify(spec.value)};`],
		[{ kind: 'strict' }, `export const __strict: __Loose<${target}> = 0;`]
	];
	if (spec.compiles) {
		body.push([
			{ kind: 'bad' },
			`export const __bad: ${target} = { __harnessInvalidProof__: 1 as const };`
		]);
	}
	(spec.read ?? []).forEach((entry, i) => {
		const mutated = JSON.stringify(replaceJsonPath(spec.value, entry.path, WRONG)).replace(
			JSON.stringify(WRONG),
			'__harnessWrong'
		);
		body.push([
			{ kind: 'read', path: entry.path },
			`export const __r${i} = ${tsReadExpression('__ok', entry.path)};`
		]);
		body.push([
			{ kind: 'mutate', path: entry.path },
			`export const __m${i}: ${target} = ${mutated};`
		]);
	});
	const scaffold = (importPath: string) => [
		`import type * as __T from ${JSON.stringify(importPath)};`,
		'export type __Loose<X> = 0 extends 1 & X ? 1 : unknown extends X ? 1 : 0;',
		'export declare const __harnessWrong: unique symbol;'
	];
	return {
		lines: (importPath) => [...scaffold(importPath), ...body.map(([, line]) => line)],
		roles: [...scaffold('').map((): Role => ({ kind: 'scaffold' })), ...body.map(([role]) => role)]
	};
}

function okFailure({ compiles, failed, first, type }: RoleFacts): string | null {
	if (compiles && failed) return `Type "${type}" rejected the locked value (${first}).`;
	if (!compiles && !failed) return `Type "${type}" accepted a value the contract rejects.`;
	return null;
}

function scaffoldFailure({ failed, first }: RoleFacts): string | null {
	return failed ? `Proof scaffolding failed: ${first}` : null;
}

function strictFailure({ failed, type }: RoleFacts): string | null {
	return failed ? `Type "${type}" is any or unknown, so it accepts every value.` : null;
}

function badFailure({ failed, type }: RoleFacts): string | null {
	return failed ? null : `Type "${type}" accepted an unrelated object, so it is too wide.`;
}

function readFailure({ failed, first, type }: RoleFacts, path: string): string | null {
	return failed ? `Path ${path} cannot be read from "${type}" (${first}).` : null;
}

function mutateFailure({ failed, type }: RoleFacts, path: string): string | null {
	return failed ? null : `Field ${path} of "${type}" accepts any value (any/unknown).`;
}

function failure(role: Role, type: string, errors: string[], compiles: boolean): string | null {
	const facts = { compiles, failed: errors.length > 0, first: errors[0] ?? '', type };
	switch (role.kind) {
		case 'scaffold':
			return scaffoldFailure(facts);
		case 'ok':
			return okFailure(facts);
		case 'strict':
			return strictFailure(facts);
		case 'bad':
			return badFailure(facts);
		case 'read':
			return readFailure(facts, role.path);
		case 'mutate':
			return mutateFailure(facts, role.path);
	}
}

export function judgeValueProof(
	ctx: Ctx,
	spec: ValueTypeCheck,
	proof: ValueProof,
	lineErrors: Map<number, string[]>
): RowShadowResult {
	const base = { ...ctx, lane: 'node' as const };
	const stray = lineErrors.get(-1);
	if (stray) {
		return { ...base, verdict: 'not-expressible', reason: `Proof failed: ${stray[0]}` };
	}
	for (const [line, role] of proof.roles.entries()) {
		const reason = failure(role, spec.type, lineErrors.get(line) ?? [], spec.compiles);
		if (!reason) continue;
		const verdict = role.kind === 'scaffold' ? 'not-expressible' : 'refused';
		return { ...base, verdict, stage: 'assertion', reason };
	}
	const reads = spec.read?.map((entry) => entry.path).join(', ');
	const what = spec.compiles
		? `accepted the locked value${reads ? ` and types ${reads} strictly` : ''}`
		: 'rejected the locked value';
	return { ...base, verdict: 'proven', reason: `compile-proof: ${spec.type} ${what}.` };
}
