import { checkParts } from '../run-checks';
import type { SharedCheck } from './sharedCheck.types';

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
// test:e2e took 34 of the last serial run's 97 minutes, so it gets more slices than CI uses.
const e2eSlices = 4;

function releaseParts(): [string, readonly string[], string?][] {
	const apps = checkParts.apps!.steps;
	return [
		['static-unit', checkParts['static-unit']!.steps],
		['package', checkParts.package!.steps],
		['desktop', checkParts.desktop!.steps],
		['hub', ['build:kernel', 'build', 'check:hub']],
		['apps', apps.filter((id) => id !== 'check:hub')],
		...Array.from({ length: e2eSlices }, (_, index): [string, readonly string[], string] => [
			`e2e-${index + 1}`,
			['build:kernel', 'test:e2e'],
			`${index + 1}/${e2eSlices}`
		])
	];
}

/**
 * Split a release into shards that each start from a clean checkout. Every check is reported by
 * exactly one shard, except test:e2e, whose slices join into one verdict.
 */
export function planReleaseShards(checks: readonly SharedCheck[]): ReleaseShard[] {
	const byId = new Map(checks.map((check) => [check.id, check]));
	const claimed = new Set<string>();
	const shards = releaseParts().map(([name, ids, slice]) => {
		const steps: ReleaseStep[] = [];
		for (const id of ids) {
			const check = byId.get(id);
			if (!check) continue;
			if (slice && id === 'test:e2e') {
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
	const rest = checks.filter(({ id }) => !claimed.has(id));
	if (rest.length)
		shards.push({ name: 'factories', steps: rest.map((check) => ({ check, reported: true })) });
	return shards.filter(({ steps }) => steps.some(({ reported }) => reported));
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
