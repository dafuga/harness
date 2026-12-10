import type {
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
import { pickTrackerModel } from '../../../utils/agents-providers/pickTrackerModel';
import type { TrackerModelItem } from '../../../utils/agents-providers/classifyTrackerTask.types';
import type { TrackerWorkKind } from '../../../utils/projects-sessions/trackerMachine.types';
import { trackerMachineSample } from '../tracker-native-runtime-service/trackerFleetSampleSchema';
import { hostHasCapabilities, trackerRequiredCapabilities } from './trackerLaunchCapabilities';
import type { TrackerCapabilitySubject } from './trackerLaunchCapabilities.types';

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
		return 'daniel-primary-mbp';
	return undefined;
}

/**
 * The best computer for a task, among those whose launcher is polling, maps the task's project
 * and has a free slot. The score uses the work estimate and both host resources.
 * Returns undefined when none is known to fit, or when the task names a local checkout.
 */
export function trackerLaunchPlacement(
	item: TrackerModelItem & TrackerCapabilitySubject & { repo?: string | null },
	view: TrackerFleetView,
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): TrackerPlacedLaunch | undefined {
	if (item.repo) return undefined;
	const project = (item.project ?? item.agent)?.toLowerCase();
	if (!project) return undefined;
	const sessionSlots = launcherNodes(
		view,
		{
			project,
			onlyNode: trackerDesktopLaunchHost(item),
			required: trackerRequiredCapabilities(item)
		},
		reserved
	);
	if (!sessionSlots.size) return undefined;
	const cli = pickedCli(item, view.now());
	if (!cli) return undefined;
	const work = workShape(item, cli);
	const placement = view.machines.place({
		kind: work.kind,
		reserved,
		sessionSlots,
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

/** A fresh, enabled computer that maps the project and advertises every required capability. */
export function trackerCapableLaunchHost(
	item: TrackerModelItem & TrackerCapabilitySubject & { repo?: string | null },
	view: TrackerFleetView
): string | undefined {
	if (item.repo) return undefined;
	const filter = {
		project: (item.project ?? item.agent)?.toLowerCase(),
		onlyNode: trackerDesktopLaunchHost(item),
		required: trackerRequiredCapabilities(item)
	};
	const now = view.now();
	return parsedSamples(view).find((sample) => runnerMatches(sample, filter, now))?.node;
}

/** Fresh capability list reported by a specific computer, or undefined when no fresh sample exists. */
export function reportedHostCapabilities(
	view: TrackerFleetView,
	node: string
): readonly string[] | undefined {
	const now = view.now();
	const sample = parsedSamples(view).find(
		(entry) => entry.node === node && isFreshTimestamp(entry.at, now)
	);
	if (!sample?.runner.capacity) return undefined;
	return sample.runner.capacity.capabilities ?? [];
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
	filter: { project: string; onlyNode?: string; required?: readonly string[] },
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): Map<string, number> {
	const now = view.now();
	return new Map(
		parsedSamples(view)
			.filter((sample) => runnerMatches(sample, filter, now))
			.flatMap(({ node, runner: { capacity } }) => {
				const slots = (capacity?.freeSlots ?? 0) - (reserved?.get(node)?.sessions ?? 0);
				return slots > 0 ? [[node, slots] as const] : [];
			})
	);
}

function parsedSamples(view: TrackerFleetView) {
	return view
		.samples()
		.map((value) => trackerMachineSample.safeParse(value).data)
		.filter((sample) => sample !== undefined);
}

function isFreshTimestamp(at: string | null | undefined, now: number): boolean {
	return Boolean(at) && Math.abs(now - Date.parse(at!)) <= runnerAge;
}

function isHealthyRunner(sample: ReturnType<typeof parsedSamples>[number], now: number): boolean {
	const { at, runner } = sample;
	return (
		isFreshTimestamp(at, now) &&
		Boolean(runner.enabled) &&
		!runner.last_error &&
		isFreshTimestamp(runner.last_tick_at, now) &&
		Boolean(runner.capacity)
	);
}

function runnerMatches(
	sample: ReturnType<typeof parsedSamples>[number],
	filter: { project?: string; onlyNode?: string; required?: readonly string[] },
	now: number
): boolean {
	if (!isHealthyRunner(sample, now)) return false;
	if (filter.onlyNode && sample.node !== filter.onlyNode) return false;
	const capacity = sample.runner.capacity!;
	if (filter.project && !capacity.projects[filter.project]) return false;
	return hostHasCapabilities(capacity.capabilities, filter.required ?? []);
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
