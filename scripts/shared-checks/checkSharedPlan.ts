import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../../src/core/errors';
import { groupChecks } from './checkBatching';
import { partialRelease, planReleaseShards } from './checkReleasePlan';
import type { ReleaseShard } from './checkRelease.types';
import { allowsE2e } from './checkScheduling';
import type { CandidateTree, CheckPlan, SharedCheck } from './sharedCheck.types';

const focusedUnitChunk = 16;
const focusedBrowserChunk = 10;
const focusedNamePattern = /^(?:static|(?:unit|e2e|factory|check)-[1-9]\d*)$/;

function chunkChecks(checks: readonly SharedCheck[], size: number): SharedCheck[][] {
	const chunks: SharedCheck[][] = [];
	for (let offset = 0; offset < checks.length; offset += size)
		chunks.push(checks.slice(offset, offset + size));
	return chunks;
}

function focusedPrefix(checks: readonly SharedCheck[]): 'unit' | 'e2e' | 'factory' | 'check' {
	if (checks.some((check) => check.browser)) return 'e2e';
	if (checks.every((check) => check.id.startsWith('test-factory:'))) return 'factory';
	if (checks.some((check) => check.command.join(' ').includes('vitest'))) return 'unit';
	return 'check';
}

/**
 * Split a focused PR check plan into deterministic, warm-batched claimable shards.
 * Compatible Vitest/Playwright/container checks stay grouped in the same shard so they
 * share a warm worker or container while spreading large PRs across computers.
 */
export function planFocusedShards(
	checks: readonly SharedCheck[],
	parts?: readonly string[]
): ReleaseShard[] {
	const staticChecks = checks.filter((check) => check.id.startsWith('static:'));
	const otherChecks = checks.filter((check) => !check.id.startsWith('static:'));
	const shards: ReleaseShard[] = [];
	if (staticChecks.length)
		shards.push({
			name: 'static',
			steps: staticChecks.map((check) => ({ check, reported: true }))
		});
	const counts = { unit: 0, e2e: 0, factory: 0, check: 0 };
	for (const group of groupChecks(otherChecks)) {
		const browser = group.checks.some((check) => check.browser);
		const limit = group.descriptor ? (browser ? focusedBrowserChunk : focusedUnitChunk) : 1;
		for (const batch of chunkChecks(group.checks, limit)) {
			const kind = focusedPrefix(batch);
			shards.push({
				name: `${kind}-${++counts[kind]}`,
				steps: batch.map((check) => ({ check, reported: true }))
			});
		}
	}
	return parts ? shards.filter(({ name }) => parts.includes(name)) : shards;
}

/** Plan claimable shards for either a full release or a focused PR check. */
export function planSharedShards(
	plan: Pick<CheckPlan, 'mode' | 'checks'>,
	parts?: readonly string[]
): ReleaseShard[] {
	return plan.mode === 'release'
		? planReleaseShards(plan.checks, parts)
		: planFocusedShards(plan.checks, parts);
}

/** Keep only the checks and shards that this computer is allowed and asked to run. */
export function partialSharedPlan(
	plan: CheckPlan,
	candidate: Pick<CandidateTree, 'parts' | 'share'>,
	browser = allowsE2e()
): CheckPlan {
	if (!candidate.parts && !candidate.share) return plan;
	if (plan.mode === 'release') return partialRelease(plan, candidate, browser);
	if (plan.mode !== 'focused') return plan;
	const allowed = planFocusedShards(plan.checks, candidate.parts).filter(
		({ steps }) => !candidate.share || browser || !steps.some(({ check }) => check.browser)
	);
	const used = new Set(allowed.flatMap(({ steps }) => steps.map(({ check }) => check.id)));
	return {
		...plan,
		parts: allowed.map(({ name }) => name),
		checks: plan.checks.filter(({ id }) => used.has(id))
	};
}

/** Parse comma-separated focused shard names used during survivor recovery. */
export function focusedPartNames(value: string | undefined): string[] | undefined {
	if (value === undefined) return undefined;
	const names = [...new Set(value.split(','))].sort();
	const invalid = names.filter((name) => !focusedNamePattern.test(name));
	if (!names.length || invalid.length)
		throw new ExpectedCliError(`Unknown focused check part(s): ${invalid.join(', ')}.`);
	return names;
}

/** Validate --share and --share-base flags for shared release or PR checks. */
export function validateShareFlags(values: {
	share?: string;
	exact?: boolean;
	parts?: string;
	'share-base'?: string;
}): void {
	if (values.share !== undefined && (!values.exact || values.parts))
		throw new ExpectedCliError('--share needs --exact, and cannot use --parts.');
	if (values['share-base'] !== undefined && !values.share && !values.parts)
		throw new ExpectedCliError('--share-base can only be used with --share or --parts.');
	if (values['share-base'] !== undefined && !/^[0-9a-f]{40}$/.test(values['share-base']))
		throw new ExpectedCliError('Expected a 40-character commit SHA for --share-base.');
}

/** Validate shared-check CLI arguments and return normalized values. */
export function parseSharedCheckArgs(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			commit: { type: 'string' },
			item: { type: 'string' },
			release: { type: 'boolean' },
			parts: { type: 'string' },
			share: { type: 'string' },
			exact: { type: 'boolean' },
			priority: { type: 'string' },
			json: { type: 'boolean' },
			help: { type: 'boolean' },
			serve: { type: 'boolean' },
			drain: { type: 'boolean' },
			cancel: { type: 'string' },
			supersede: { type: 'string' },
			'ci-base': { type: 'string' },
			'share-base': { type: 'string' }
		}
	});
	if (
		values.cancel !== undefined &&
		Object.keys(values).some((k) => !['cancel', 'json'].includes(k))
	)
		throw new ExpectedCliError('--cancel can only be combined with --json.');
	if (values.drain && Object.keys(values).length > 1)
		throw new ExpectedCliError('--drain runs the queue worker alone.');
	if (values.supersede !== undefined && values.serve)
		throw new ExpectedCliError('--supersede requires a candidate submission.');
	validateShareFlags(values);
	const shareId = values.share === 'all' ? undefined : values.share;
	for (const id of [values.cancel, values.supersede, shareId]) {
		if (id !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
			throw new ExpectedCliError('Expected a shared check request ID.');
	}
	return values;
}
