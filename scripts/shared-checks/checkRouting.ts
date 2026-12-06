// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
	TrackerPlacement,
	TrackerPlacementCandidate
} from '../../src/utils/projects-sessions/trackerMachine.types';
import { trackerMacRole } from '../../src/utils/projects-sessions/trackerMachineStatus';
import { trustedCheckRemote } from './checkCache';
import { dispatchRemoteCheck, remoteCheckScript } from './checkRemoteDispatch';
import type { CheckRouteInput, CheckRouter, RemoteCheckOutcome } from './checkRouting.types';
import { checkSlotWeight, localTrackerNode } from './checkScheduling';
import type { CheckRequest } from './sharedCheck.types';

const defaultTrackerBin = join(homedir(), '.local', 'bin', 'tracker');

export { dispatchRemoteCheck, remoteCheckScript };
export type { CheckRouteInput, CheckRouter, RemoteCheckOutcome };

export function selectCheckTargets(input: CheckRouteInput): string[] {
	const { placement, localNode, localSlotsUsed, localCapacity, neededSlots, release } = input;
	const eligible = placement.ranked
		.filter((candidate) => isEligibleCandidate(candidate, localNode, release))
		.sort((left, right) => (right.score ?? -Infinity) - (left.score ?? -Infinity));
	if (localNode && localSlotsUsed + neededSlots > localCapacity) {
		const other = eligible.filter(({ node }) => node !== localNode);
		const local = eligible.filter(({ node }) => node === localNode);
		return [...other, ...local].map(({ node }) => node);
	}
	return eligible.map(({ node }) => node);
}

function isEligibleCandidate(
	candidate: TrackerPlacementCandidate,
	localNode: string | undefined,
	release: boolean
): boolean {
	if (candidate.status === 'offline' || !candidate.fits || candidate.score === null) return false;
	return trackerMacRole(candidate.role) || (candidate.node === localNode && !release);
}

export function routeSharedCheck(options: {
	request: CheckRequest;
	localSlotsUsed: number;
	localCapacity: number;
	router?: CheckRouter;
	env?: Record<string, string | undefined>;
}): RemoteCheckOutcome | undefined {
	const { request, localSlotsUsed, localCapacity, router, env = process.env } = options;
	const placement = resolvePlacement(request, router, env);
	if (!placement) return undefined;
	const localNode = router?.localNode ?? localTrackerNode();
	const targets = selectCheckTargets({
		placement,
		localNode,
		localSlotsUsed,
		localCapacity,
		neededSlots: checkSlotWeight(request.release, localCapacity),
		release: request.release
	});
	return tryRemoteTargets(targets, localNode, request, router?.dispatch);
}

function resolvePlacement(
	request: CheckRequest,
	router: CheckRouter | undefined,
	env: Record<string, string | undefined>
): TrackerPlacement | undefined {
	if (
		env.HARNESS_SHARED_CHECK_ROUTED === '1' ||
		env.HARNESS_SHARED_CHECK_LOCAL === '1' ||
		env.GITHUB_ACTIONS === 'true'
	)
		return undefined;
	if (!router?.place && !trustedCheckRemote(request.repo)) return undefined;
	return (router?.place ?? readPlacement)(request.release ? 'browser-tests' : 'build');
}

function tryRemoteTargets(
	targets: readonly string[],
	localNode: string | undefined,
	request: CheckRequest,
	dispatch = dispatchRemoteCheck
): RemoteCheckOutcome | undefined {
	for (const target of targets) {
		if (target === localNode) return undefined;
		console.error(
			`Routing shared check ${request.id} for ${request.commit.slice(0, 12)} to ${target}.`
		);
		const outcome = dispatch(target, request);
		if (outcome) return outcome;
		console.error(`Remote shared check on ${target} unavailable; trying next computer.`);
	}
	return undefined;
}

export function readPlacement(kind: 'build' | 'browser-tests'): TrackerPlacement | undefined {
	const result = spawnSync(defaultTrackerBin, ['place', '--kind', kind, '--json'], {
		encoding: 'utf8',
		timeout: 2_500,
		maxBuffer: 64 * 1024,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	if (result.status !== 0) return undefined;
	try {
		return JSON.parse(result.stdout) as TrackerPlacement;
	} catch {
		return undefined;
	}
}
