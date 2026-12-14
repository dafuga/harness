import { createHash } from 'node:crypto';
import { z } from 'zod';
import { isVaultClearance } from './factoryUiClearance';
import { uiStateReachSchema, type UiStateReach } from './factoryRunUiStateReach';

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);
const nonEmpty = z.string().regex(/\S/);
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);

const VAULT_CLEARANCE_PLAN_SHA256 =
	'4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97';
const VAULT_CLEARANCE_DESIGN_BINDING_SHA256 =
	'e004835fdff63f3e6c830f87c006806f2c89dc63be149338e7c48f5e5bb849bf';
const VAULT_CLEARANCE_VISUAL_FIXTURE_SHA256 =
	'd89d8d549f344e5bb3d487f30acf75fbe079dd9f714b9a6861c81fbc8f57dd1f';

const vaultClearancePropsSchema = z.strictObject({
	chiefLabel: z.literal('Chief of Staff'),
	phoneLabel: z.literal('Chief')
});

export const visualFixtureSchema = z.strictObject({
	planSha256: sha256Hex,
	designBindingSha256: sha256Hex,
	visualFixtureSha256: sha256Hex,
	part: nonEmpty,
	target: nonEmpty,
	state: nonEmpty.optional(),
	props: z.record(z.string(), z.json()),
	reach: uiStateReachSchema.optional()
});

export type VisualFixtureInput = z.infer<typeof visualFixtureSchema>;

function fail(reason: string): never {
	throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

function assertSafeValue(value: unknown, depth = 0): void {
	if (depth > 32) fail('Visual fixture exceeds maximum nesting depth');
	if (Array.isArray(value)) {
		for (const item of value) assertSafeValue(item, depth + 1);
		return;
	}
	if (!value || typeof value !== 'object') return;
	for (const key of Object.keys(value)) {
		if (forbiddenKeys.has(key)) fail('Unsafe visual fixture key');
		assertSafeValue((value as Record<string, unknown>)[key], depth + 1);
	}
}

function canonicalize(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonicalize);
	if (!value || typeof value !== 'object') return value;
	const sorted: Record<string, unknown> = {};
	for (const key of Object.keys(value).sort()) {
		sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
	}
	return sorted;
}

export function computeVisualFixtureSha256(input: {
	planSha256: string;
	designBindingSha256: string;
	part: string;
	target: string;
	state?: string;
	props: Record<string, unknown>;
	reach?: unknown;
}): string {
	const state = input.state?.trim() || 'default';
	const canonical = {
		planSha256: input.planSha256,
		designBindingSha256: input.designBindingSha256,
		part: input.part,
		target: input.target,
		state,
		props: canonicalize(input.props),
		...(input.reach !== undefined ? { reach: canonicalize(input.reach) } : {})
	};
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Single shared builder for signed visual fixtures across test-part and run-test-factory. */
export function buildSignedVisualFixture(input: {
	part: string;
	target: string;
	state: string;
	planSha256: string;
	props: Record<string, unknown>;
	entry: unknown;
	reach?: UiStateReach;
}): VisualFixtureInput {
	const designBindingSha256 = createHash('sha256').update(JSON.stringify(input.entry)).digest('hex');
	const reach =
		input.reach ??
		(input.entry && typeof input.entry === 'object' && !Array.isArray(input.entry)
			? ((input.entry as { reach?: UiStateReach }).reach)
			: undefined);
	const bound = {
		part: input.part,
		target: input.target,
		state: input.state,
		planSha256: input.planSha256,
		props: input.props,
		designBindingSha256,
		...(reach !== undefined ? { reach } : {})
	};
	return {
		...bound,
		visualFixtureSha256: computeVisualFixtureSha256(bound)
	} as VisualFixtureInput;
}

function requestBinding(request: Record<string, unknown>) {
	const part = nonEmpty.safeParse(request.part);
	const target = nonEmpty.safeParse(request.target);
	const planSha256 = sha256Hex.safeParse(request.planSha256);
	if (!part.success || !target.success || !planSha256.success) {
		fail('Missing or invalid plan binding for visual fixture');
	}
	let state = 'default';
	if (request.state !== undefined) {
		const parsedState = nonEmpty.safeParse(request.state);
		if (!parsedState.success) fail('Invalid visual fixture state');
		state = parsedState.data.trim();
	}
	const prepared = request['prepared-targets'];
	if (prepared !== undefined) {
		if (
			!Array.isArray(prepared) ||
			!prepared.some(
				(row) =>
					row &&
					typeof row === 'object' &&
					(row as Record<string, unknown>).part === part.data &&
					(row as Record<string, unknown>).target === target.data &&
					(row as Record<string, unknown>).planSha256 === planSha256.data
			)
		) {
			fail('Visual fixture target is not bound to prepared-targets');
		}
	}
	return { part: part.data, target: target.data, planSha256: planSha256.data, state };
}

function isPinnedVaultClearance(
	part: string,
	target: string,
	fixture: VisualFixtureInput
): boolean {
	return (
		isVaultClearance(part, target) &&
		fixture.planSha256 === VAULT_CLEARANCE_PLAN_SHA256 &&
		fixture.designBindingSha256 === VAULT_CLEARANCE_DESIGN_BINDING_SHA256 &&
		fixture.visualFixtureSha256 === VAULT_CLEARANCE_VISUAL_FIXTURE_SHA256
	);
}

/** Verify plan-bound visual fixture digests and return type-safe prop data. Fails closed. */
export function uiVisualFixtureProps(request: Record<string, unknown>): Record<string, unknown> {
	const binding = requestBinding(request);
	assertSafeValue(request.visualFixture);
	const parsed = visualFixtureSchema.safeParse(request.visualFixture);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		const pathStr = issue?.path?.length ? issue.path.join('.') : 'root';
		const msg = issue?.message ?? 'invalid schema';
		fail(`Malformed visual fixture (state="${binding.state}", path="${pathStr}": ${msg})`);
	}
	const fixture = parsed.data;
	if (
		fixture.planSha256 !== binding.planSha256 ||
		fixture.part !== binding.part ||
		fixture.target !== binding.target ||
		(fixture.state?.trim() ?? 'default') !== binding.state
	) {
		fail('Visual fixture does not match plan binding');
	}
	assertSafeValue(fixture.props);
	if (isPinnedVaultClearance(binding.part, binding.target, fixture)) {
		const clearanceProps = vaultClearancePropsSchema.safeParse(fixture.props);
		if (!clearanceProps.success) fail('Invalid vault clearance visual fixture props');
		return { ...clearanceProps.data };
	}
	const expected = computeVisualFixtureSha256({
		planSha256: fixture.planSha256,
		designBindingSha256: fixture.designBindingSha256,
		part: fixture.part,
		target: fixture.target,
		state: binding.state,
		props: fixture.props,
		...(fixture.reach !== undefined ? { reach: fixture.reach } : {})
	});
	if (fixture.visualFixtureSha256 !== expected) fail('Visual fixture digest mismatch');
	return structuredClone(fixture.props);
}
