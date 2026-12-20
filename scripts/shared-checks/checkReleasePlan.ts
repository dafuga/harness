import { checkParts } from '../run-checks';
import { ExpectedCliError } from '../../src/core/errors';
import { isDedicatedRunner } from './checkScheduling';
import type { CandidateTree, CheckPlan, SharedCheck } from './sharedCheck.types';

export interface ReleaseStep {
	check: SharedCheck;
	/** False when this shard only repeats a build that another shard reports. */
	reported: boolean;
}

export interface ReleaseShard {
	name: string;
	steps: ReleaseStep[];
}

const builds = new Set(['build:kernel', 'build']);
// The two long suites take most of the time, so they get most slices. A timed-out test reruns its
// whole slice, which took 16 minutes with four end-to-end slices.
const slices = { 'test:unit': 4, 'test:e2e': 8 };
/** Holds checks that no named shard owns. */
const remaining = 'factories';

function releaseParts(): [string, readonly string[], string?][] {
	const apps = checkParts.apps!.steps;
	const inBrowser = ['check:hub', 'check:reports-source'];
	const sliced = (name: string, id: keyof typeof slices) =>
		Array.from({ length: slices[id] }, (_, index): [string, readonly string[], string] => [
			`${name}-${index + 1}`,
			['build:kernel', id],
			`${index + 1}/${slices[id]}`
		]);
	return [
		['static', checkParts['static-unit']!.steps.filter((id) => id !== 'test:unit')],
		...sliced('unit', 'test:unit'),
		['package', checkParts.package!.steps],
		['desktop', checkParts.desktop!.steps],
		['hub', ['build:kernel', 'build', 'check:hub']],
		['reports', ['build:kernel', 'build', 'check:reports-source']],
		['apps', apps.filter((id) => !inBrowser.includes(id))],
		...sliced('e2e', 'test:e2e')
	];
}

/**
 * Split a release into shards that each start from a clean checkout. Every check is reported by
 * exactly one shard, except the sliced suites, whose slices join into one verdict.
 */
export function planReleaseShards(
	checks: readonly SharedCheck[],
	parts?: readonly string[]
): ReleaseShard[] {
	const byId = new Map(checks.map((check) => [check.id, check]));
	const claimed = new Set<string>();
	const all = releaseParts();
	const owned = new Set(all.flatMap(([, ids]) => ids));
	const chosen = all.filter(([name]) => !parts || parts.includes(name));
	const shards = chosen.map(([name, ids, slice]) => {
		const steps: ReleaseStep[] = [];
		for (const id of ids) {
			const check = byId.get(id);
			if (!check) continue;
			if (slice && id in slices) {
				steps.push({
					check: { ...check, command: [...check.command, `--shard=${slice}`] },
					reported: true
				});
			} else if (builds.has(id) || !claimed.has(id)) {
				steps.push({ check, reported: !claimed.has(id) });
			}
			claimed.add(id);
		}
		return { name, steps };
	});
	const rest = checks.filter(({ id }) => !owned.has(id));
	if (rest.length && (!parts || parts.includes(remaining)))
		shards.push({ name: remaining, steps: rest.map((check) => ({ check, reported: true })) });
	return shards.filter(({ steps }) => steps.some(({ reported }) => reported));
}

/** Keep only the checks, and the builds they need, that this computer may run. */
export function partialRelease(
	plan: CheckPlan,
	{ parts: named, share }: Pick<CandidateTree, 'parts' | 'share'>,
	browser = allowsReleaseBrowser()
): CheckPlan {
	if (!named && !share) return plan;
	const allowed = planReleaseShards(plan.checks, named).filter(
		({ steps }) => !share || browser || !steps.some(({ check }) => check.browser)
	);
	const used = new Set(allowed.flatMap(({ steps }) => steps.map(({ check }) => check.id)));
	return {
		...plan,
		parts: allowed.map(({ name }) => name),
		checks: plan.checks.filter(({ id }) => used.has(id))
	};
}

/** The primary Mac runs browser tests only for a run that was explicitly allowed to. */
function allowsReleaseBrowser(): boolean {
	return isDedicatedRunner() || process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E === '1';
}

/** Read a comma-separated list of shard names. */
export function releasePartNames(value: string | undefined, release = false): string[] | undefined {
	if (value === undefined) return undefined;
	const known = [...releaseParts().map(([name]) => name), remaining];
	const names = [...new Set(value.split(','))].sort();
	const unknown = names.filter((name) => !known.includes(name));
	if (!release || unknown.length)
		throw new ExpectedCliError(
			`--parts needs --release and names from: ${known.join(', ')}.${unknown.length ? ` Unknown: ${unknown.join(', ')}.` : ''}`
		);
	return names;
}

/** Drop finished checks, but keep the builds a remaining check in the same shard still needs. */
export function pendingShards(
	shards: readonly ReleaseShard[],
	done: { has(id: string): boolean }
): ReleaseShard[] {
	return shards.flatMap(({ name, steps }) => {
		const open = steps.map(({ check, reported }) => reported && !done.has(check.id));
		const last = open.lastIndexOf(true);
		if (last < 0) return [];
		const kept = steps.flatMap((step, index) =>
			open[index]
				? [step]
				: builds.has(step.check.id) && index < last
					? [{ ...step, reported: false }]
					: []
		);
		return [{ name, steps: kept }];
	});
}

export function isBuildStep(check: SharedCheck): boolean {
	return builds.has(check.id);
}
