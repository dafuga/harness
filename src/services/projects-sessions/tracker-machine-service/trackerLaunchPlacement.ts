import type {
	TrackerPlacedLaunch,
	TrackerFleetView,
	TrackerLaunchSubject,
	TrackerPlacementReservation
} from './trackerLaunchPlacement.types';
// @harness-uid u_5hr7siszzq
import {
	classifyTrackerTask,
	sizeOf,
	trackerTaskRoute
} from '../../../utils/agents-providers/classifyTrackerTask';
import { pickTrackerModel } from '../../../utils/agents-providers/pickTrackerModel';
import type { TrackerModelItem } from '../../../utils/agents-providers/classifyTrackerTask.types';
import type { TrackerWorkKind } from '../../../utils/projects-sessions/trackerMachine.types';
import { trackerMachineSample } from '../tracker-native-runtime-service/trackerFleetSampleSchema';
import {
	canonicalNode,
	trackerFleetNodes
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';

const harnessNode = 'dcnuc3';
const primaryMac = 'daniel-primary-mbp';
const macNodes = new Set([primaryMac, 'harbor-mbp-2']);
const nativeOnly = /^(?:macos|ios)-only:/i;
const runnerAge = 120_000;
const lightKinds = new Set(['docs', 'chore', 'triage']);
const browserWork = /\b(browser|playwright|e2e)\b/i;
const buildWork = /^(?:please\s+)?(?:run|start|execute)\b[^\n.!?]*\b(?:builds?|tests?|suites?)\b/i;
const desktopChrome = /\b(?:chrome|chromium|cdp)\b/i;

/** Desktop computer-use requires the primary Mac's browser and session. */
export function trackerDesktopLaunchHost(item: TrackerModelItem): string | undefined {
	if (
		trackerTaskRoute(item) === 'computer-use' ||
		desktopChrome.test(`${item.title ?? ''} ${item.notes ?? ''}`)
	)
		return primaryMac;
	return undefined;
}

/** Harness runs on the NUC unless the request explicitly sends a native-only step to a Mac. */
export function trackerHarnessLaunchHost(item: TrackerLaunchSubject): string | undefined {
	const projects = [item.project, item.agent, item.repo?.split(/[\\/]/).filter(Boolean).at(-1)];
	if (!projects.some((name) => name?.trim().toLowerCase() === 'harness')) return undefined;
	const requested = canonicalNode(item.computer ?? '', {});
	return macNodes.has(requested) && nativeOnly.test(item.title?.trim() ?? '')
		? requested
		: harnessNode;
}

/** Apply the deployment's fleet policy while leaving independent Tracker installations portable. */
export function trackerLaunchHostAllowed(item: TrackerLaunchSubject, node: string): boolean {
	if (!trackerFleetNodes.includes(node)) return true;
	const harness = trackerHarnessLaunchHost(item);
	return harness ? node === harness : macNodes.has(node);
}

/**
 * The best computer for a task, among those whose launcher is polling, maps the task's project
 * and has a free slot. The score uses the work estimate and both host resources.
 * Returns undefined when none is known to fit, or when the task names a local checkout.
 */
export function trackerLaunchPlacement(
	item: TrackerLaunchSubject,
	view: TrackerFleetView,
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): TrackerPlacedLaunch | undefined {
	if (item.repo) return undefined;
	const project = (item.project ?? item.agent)?.trim().toLowerCase();
	if (!project) return undefined;
	const sessionSlots = launcherNodes(view, { project, item }, reserved);
	if (!sessionSlots.size) return undefined;
	const cli = pickedCli(item, view.now());
	if (!cli) return undefined;
	const work = workShape(item, cli);
	const placement = view.machines.place({
		kind: work.kind,
		reserved,
		sessionSlots,
		agentSession: !work.heavy && trackerHarnessLaunchHost(item) !== harnessNode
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

function pickedCli(item: TrackerModelItem, now: number): string | undefined {
	try {
		return pickTrackerModel(item, { now }).rung.cli;
	} catch {
		return undefined;
	}
}

function launcherNodes(
	view: TrackerFleetView,
	{ project, item }: { project: string; item: TrackerLaunchSubject },
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): Map<string, number> {
	const now = view.now();
	const desktop = trackerHarnessLaunchHost(item) ? undefined : trackerDesktopLaunchHost(item);
	const fleet = trackerFleetNodes.includes(view.machines.store.node);
	const fresh = (at?: string | null) => Boolean(at) && Math.abs(now - Date.parse(at!)) <= runnerAge;
	return new Map(
		view
			.samples()
			.map((value) => trackerMachineSample.safeParse(value).data)
			.filter((sample) => sample !== undefined)
			.filter(
				({ node, at }) =>
					fresh(at) &&
					(!desktop || node === desktop) &&
					(!fleet || (trackerFleetNodes.includes(node) && trackerLaunchHostAllowed(item, node)))
			)
			.flatMap(({ node, runner: { enabled, last_error, last_tick_at, capacity } }) => {
				if (!capacity?.projects[project] || !enabled || last_error || !fresh(last_tick_at))
					return [];
				const slots = capacity.freeSlots - (reserved?.get(node)?.sessions ?? 0);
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
