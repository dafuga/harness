// @harness-uid u_5hr7siszzq
import type {
	PlacementCapacity,
	TrackerFleetView,
	TrackerPlacementReservation
} from './trackerLaunchPlacement.types';
import { trackerMachineSample } from '../tracker-native-runtime-service/trackerFleetSampleSchema';

const runnerAge = 120_000;

export function launcherNodes(
	view: TrackerFleetView,
	{
		project,
		onlyNode,
		requiresMuseKey,
		requiresDockerDaemon,
		muse
	}: {
		project?: string;
		onlyNode?: string;
		requiresMuseKey?: boolean;
		requiresDockerDaemon?: boolean;
		muse?: boolean;
	},
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): Map<string, number> {
	const now = view.now();
	const fresh = (at?: string | null) => Boolean(at) && Math.abs(now - Date.parse(at!)) <= runnerAge;
	return new Map(
		view
			.samples()
			.map((value) => trackerMachineSample.safeParse(value).data)
			.filter((sample) => sample !== undefined)
			.filter(({ node, at }) => fresh(at) && (!onlyNode || node === onlyNode))
			.flatMap(({ node, runner }) => {
				if (
					!runnerAcceptsPlacement(
						runner,
						{ project, requiresMuseKey, requiresDockerDaemon, muse },
						fresh
					)
				)
					return [];
				const slots = runner.capacity!.freeSlots - (reserved?.get(node)?.sessions ?? 0);
				return slots > 0 ? [[node, slots] as const] : [];
			})
	);
}

function museCapabilityReady(capacity: PlacementCapacity): boolean {
	if (capacity?.museReady === false || capacity?.capabilities?.museKey === false) return false;
	return capacity?.museReady === true || capacity?.capabilities?.museKey === true;
}

function runnerAcceptsPlacement(
	runner: {
		enabled?: boolean | null;
		last_error?: string | null;
		last_tick_at?: string | null;
		capacity?: {
			freeSlots: number;
			projects: Record<string, unknown>;
			generalWorkspace?: boolean;
			capabilities?: { museKey?: boolean; dockerDaemon?: boolean };
			museReady?: boolean;
		} | null;
	},
	requirements: {
		project?: string;
		requiresMuseKey?: boolean;
		requiresDockerDaemon?: boolean;
		muse?: boolean;
	},
	fresh: (at?: string | null) => boolean
): boolean {
	const { enabled, last_error, last_tick_at, capacity } = runner;
	if (
		!runnerHasWorkspace(capacity, requirements.project) ||
		!enabled ||
		last_error ||
		!fresh(last_tick_at)
	)
		return false;
	if (!dockerCapabilityReady(capacity, requirements.requiresDockerDaemon)) return false;
	if (!requirements.requiresMuseKey && !requirements.muse) return true;
	return museCapabilityReady(capacity);
}

function runnerHasWorkspace(capacity: PlacementCapacity, project?: string): boolean {
	return project ? Boolean(capacity?.projects[project]) : Boolean(capacity?.generalWorkspace);
}

function dockerCapabilityReady(capacity: PlacementCapacity, requires?: boolean): boolean {
	return !requires || capacity?.capabilities?.dockerDaemon === true;
}
