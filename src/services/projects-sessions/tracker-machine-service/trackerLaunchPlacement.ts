import type {
	PlacementCapacity,
	TrackerPlacedLaunch,
	TrackerFleetView,
	TrackerPlacementReservation
} from './trackerLaunchPlacement.types';
// @harness-uid u_5hr7siszzq
import {
	classifyTrackerTask,
	sizeOf,
	trackerTaskRoute
} from '../../../utils/agents-providers/classifyTrackerTask';
import { hasExplicitModel } from '../../../utils/agents-providers/trackerExplicitModel';
import { trackerMapWork } from '../../../utils/agents-providers/trackerMapEmberRoute';
import { pickTrackerModel } from '../../../utils/agents-providers/pickTrackerModel';
import { trackerTaskType } from '../../../utils/agents-providers/trackerTaskType';
import type { TrackerModelItem } from '../../../utils/agents-providers/classifyTrackerTask.types';
import type { TrackerWorkKind } from '../../../utils/projects-sessions/trackerMachine.types';
import { trackerTaskNeedsMuseKey } from '../../../utils/projects-sessions/trackerMuseKey';
import {
	trackerTaskNeedsDockerDaemon,
	trackerTaskNeedsWorkflowPush
} from '../tracker-native-runtime-service/trackerWorkerCapabilities';
import {
	explicitGithubRepoInItem,
	workflowPushCapacityAuthorized
} from '../tracker-native-runtime-service/trackerWorkflowPushGuard';
import { trackerMachineSample } from '../tracker-native-runtime-service/trackerFleetSampleSchema';

const runnerAge = 120_000;
const lightKinds = new Set(['docs', 'chore', 'triage']);
const browserWork = /\b(browser|playwright|e2e)\b/i;
const buildWork = /^(?:please\s+)?(?:run|start|execute)\b[^\n.!?]*\b(?:builds?|tests?|suites?)\b/i;
const desktopChrome = /\b(?:chrome|chromium|cdp)\b/i;

/** Desktop computer-use requires the primary Mac's browser and session. */
export function trackerDesktopLaunchHost(item: TrackerModelItem): string | undefined {
	const type = launchTaskType(item);
	if (type === 'research') return undefined;
	if (
		type === 'computer-use' ||
		trackerTaskRoute(item) === 'computer-use' ||
		desktopChrome.test(`${item.title ?? ''} ${item.notes ?? ''}`)
	)
		return 'daniel-primary-mbp';
	return undefined;
}

function launchTaskType(item: TrackerModelItem): string {
	return item.task_type ?? trackerTaskType(item);
}

/**
 * The best polling launcher with a free slot and the task's project or general research workspace.
 * The score uses the work estimate and both host resources.
 * Returns undefined when none is known to fit, or when the task names a local checkout.
 */
export function trackerLaunchPlacement(
	item: TrackerModelItem & { repo?: string | null },
	view: TrackerFleetView,
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): TrackerPlacedLaunch | undefined {
	if (item.repo) return undefined;
	const project = (item.project ?? item.agent)?.toLowerCase();
	if (!project && launchTaskType(item) !== 'research') return undefined;
	const cli = pickedCli(item, view);
	if (!cli) return undefined;
	const capacity = launcherCapacity(item, view, { project, cli }, reserved);
	if (!capacity.slots.size) return undefined;
	const work = workShape(item, capacity.cli);
	const placement = view.machines.place({
		kind: work.kind,
		reserved,
		sessionSlots: capacity.slots,
		agentSession: !work.heavy
	});
	const best = placement.ranked.find(({ fits }) => fits);
	if (!best) return undefined;
	const reasons = best.reasons.slice(0, 2).join('; ');
	return {
		node: best.node,
		why: `${work.label} work; ${reasons}`,
		demand: { cores: placement.needs_cores, ramGB: placement.needs_ram_gb }
	};
}

function launcherCapacity(
	item: TrackerModelItem,
	view: TrackerFleetView,
	{ project, cli }: { project?: string; cli: string },
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
) {
	const requirements = {
		project,
		onlyNode: trackerDesktopLaunchHost(item),
		requiresMuseKey: trackerTaskNeedsMuseKey(item),
		requiresDockerDaemon: trackerTaskNeedsDockerDaemon(item),
		requiresWorkflowPush: trackerTaskNeedsWorkflowPush(item),
		workflowRepo: explicitGithubRepoInItem(item),
		muse: cli === 'muse'
	};
	const slots = launcherNodes(view, requirements, reserved);
	if (slots.size || !requirements.muse || !mayPlaceMapFallback(item, view)) return { slots, cli };
	return { slots: launcherNodes(view, { ...requirements, muse: false }, reserved), cli: 'codex' };
}

function mayPlaceMapFallback(item: TrackerModelItem, view: TrackerFleetView) {
	return (
		Boolean(view.taskTable?.()?.mapEmberEscapes) &&
		trackerMapWork(item) &&
		!hasExplicitModel(item) &&
		!trackerTaskNeedsMuseKey(item)
	);
}

function pickedCli(item: TrackerModelItem, view: TrackerFleetView): string | undefined {
	try {
		return pickTrackerModel(item, { now: view.now(), taskTable: view.taskTable?.() }).rung.cli;
	} catch {
		if (!trackerTaskNeedsMuseKey(item)) return undefined;
		try {
			return pickTrackerModel({ ...item, model: null, explicit_model: null }, { now: view.now() })
				.rung.cli;
		} catch {
			return undefined;
		}
	}
}

function museCapabilityReady(capacity: PlacementCapacity): boolean {
	if (capacity?.museReady === false || capacity?.capabilities?.museKey === false) return false;
	return capacity?.museReady === true || capacity?.capabilities?.museKey === true;
}

type PlacementRequirements = {
	project?: string;
	onlyNode?: string;
	requiresMuseKey?: boolean;
	requiresDockerDaemon?: boolean;
	requiresWorkflowPush?: boolean;
	workflowRepo?: string;
	muse?: boolean;
};

function runnerAcceptsPlacement(
	runner: {
		enabled?: boolean | null;
		last_error?: string | null;
		last_tick_at?: string | null;
		capacity?: PlacementCapacity;
	},
	requirements: PlacementRequirements,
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
	if (!workflowPushCapacityAuthorized(capacity, requirements)) return false;
	if (!requirements.requiresMuseKey && !requirements.muse) return true;
	return museCapabilityReady(capacity);
}

function runnerHasWorkspace(capacity: PlacementCapacity, project?: string): boolean {
	return project ? Boolean(capacity?.projects[project]) : Boolean(capacity?.generalWorkspace);
}

function dockerCapabilityReady(capacity: PlacementCapacity, requires?: boolean): boolean {
	return !requires || capacity?.capabilities?.dockerDaemon === true;
}

function launcherNodes(
	view: TrackerFleetView,
	requirements: PlacementRequirements,
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): Map<string, number> {
	const now = view.now();
	const fresh = (at?: string | null) => Boolean(at) && Math.abs(now - Date.parse(at!)) <= runnerAge;
	return new Map(
		view
			.samples()
			.map((value) => trackerMachineSample.safeParse(value).data)
			.filter((sample) => sample !== undefined)
			.filter(
				({ node, at }) => fresh(at) && (!requirements.onlyNode || node === requirements.onlyNode)
			)
			.flatMap(({ node, runner }) => {
				if (!runnerAcceptsPlacement(runner, requirements, fresh)) return [];
				const slots = runner.capacity!.freeSlots - (reserved?.get(node)?.sessions ?? 0);
				return slots > 0 ? [[node, slots] as const] : [];
			})
	);
}

function workShape(item: TrackerModelItem, cli: string) {
	const kind = classifyTrackerTask(item);
	const browser = browserWork.test(`${item.title ?? ''} ${item.notes ?? ''}`);
	const heavy =
		browser ||
		kind === 'hard' ||
		kind === 'refactor' ||
		buildWork.test(item.title ?? '') ||
		sizeOf(item) === 'large';
	const light = !heavy && lightKinds.has(kind);
	return {
		heavy,
		light,
		kind: placementKind({ browser, heavy, light, cli }),
		label: `${weight(heavy, light)} ${kind}`
	};
}

function weight(heavy: boolean, light: boolean): string {
	if (heavy) return 'heavy';
	return light ? 'light' : 'normal';
}

function placementKind(work: {
	browser: boolean;
	heavy: boolean;
	light: boolean;
	cli: string;
}): TrackerWorkKind {
	if (work.browser) return 'browser-tests';
	if (work.heavy) return 'build';
	if (work.light) return 'general';
	return work.cli === 'codex' ? 'codex' : 'claude';
}
