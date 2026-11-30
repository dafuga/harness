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
import type {
	TrackerPlacementCandidate,
	TrackerWorkKind
} from '../../../utils/projects-sessions/trackerMachine.types';
import { trackerMacRole } from '../../../utils/projects-sessions/trackerMachineStatus';
import { trackerMachineSample } from '../tracker-native-runtime-service/trackerFleetSampleSchema';
import {
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil
} from '../tracker-native-runtime-service/trackerProviderPreference';

const runnerAge = 120_000;
const nucNode = 'dcnuc3';
const lightKinds = new Set(['docs', 'chore', 'triage']);
const browserWork = /\b(browser|playwright|e2e)\b/i;
const buildWork = /^(?:please\s+)?(?:run|start|execute)\b[^\n.!?]*\b(?:builds?|tests?|suites?)\b/i;
const desktopChrome = /\b(?:chrome|chromium|cdp)\b/i;
const nucUnsupportedWork =
	/\b(?:macos|mac\s+os|darwin|xcode|ios|iphone|ipad|simulator|launchctl|launchd|keychain|testflight|safari|colima|daniel-primary-mbp|primary\s+mac|automation[- ]chrome|automation[- ]signin|signed[- ]in\s+browser|logged[- ]in\s+browser|browser\s+(?:login|session|sign[- ]?in)|shared\s+preview)\b|\/Users\/|127\.0\.0\.1:(?:5690|9222|9333|47840)/i;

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
	item: TrackerModelItem & { repo?: string | null },
	view: TrackerFleetView,
	reserved?: ReadonlyMap<string, TrackerPlacementReservation>
): TrackerPlacedLaunch | undefined {
	if (item.repo) return undefined;
	const project = (item.project ?? item.agent)?.toLowerCase();
	if (!project) return undefined;
	const cli = pickedCli(item, view);
	if (!cli) return undefined;
	const sessionSlots = launcherNodes(
		view,
		{ project, onlyNode: trackerDesktopLaunchHost(item), allowNuc: nucEligible(item, cli) },
		reserved
	);
	if (!sessionSlots.size) return undefined;
	const work = workShape(item, cli);
	const placement = view.machines.place({
		kind: work.kind,
		reserved,
		sessionSlots,
		agentSession: !work.heavy
	});
	const best = preferredCandidate(placement.ranked);
	if (!best) return undefined;
	const reasons = best.reasons.slice(0, 2).join('; ');
	return {
		node: best.node,
		why: `${work.label} work; ${reasons}`,
		demand: { cores: placement.needs_cores, ramGB: placement.needs_ram_gb }
	};
}

function nucEligible(item: TrackerModelItem, cli: string): boolean {
	return (cli === 'gemini' || cli === 'codex' || cli === 'claude') && !trackerNucWorkHold(item);
}

export function trackerNucExcludedTerms(): readonly string[] {
	return (
		process.env.TRACKER_NUC_EXCLUDED_TERMS?.split(',')
			.map((term) => term.trim().toLowerCase())
			.filter(Boolean) ?? []
	);
}

export function trackerNucWorkRestricted(
	item: TrackerModelItem,
	route?: string,
	scopedJournal = false
): boolean {
	if ((item.project ?? item.agent)?.toLowerCase() !== 'harness') return true;
	const excluded = trackerNucExcludedTerms();
	if (!excluded.length) return !scopedJournal;
	return [item.project, item.agent, route, ...nucBriefText(item)].some((text) => {
		const normalized = text?.toLowerCase() ?? '';
		return excluded.some((term) => normalized.includes(term));
	});
}

export function trackerNucWorkHold(
	item: TrackerModelItem,
	route?: string,
	scopedJournal = false
): string | null {
	if (trackerNucWorkRestricted(item, route, scopedJournal))
		return 'Work is outside the configured scope for dcnuc3';
	const needsMac = nucBriefText(item).some((text) => nucUnsupportedWork.test(text ?? ''));
	return item.sensitive || trackerDesktopLaunchHost(item) || needsMac
		? 'Mac-bound or sensitive work is unavailable on dcnuc3'
		: null;
}

function nucBriefText(item: TrackerModelItem) {
	return [
		item.title,
		item.notes,
		item.brief,
		item.adapter_instructions,
		...(item.notes_log?.map(({ text }) => text) ?? [])
	];
}

function preferredCandidate(ranked: readonly TrackerPlacementCandidate[]) {
	const fitting = ranked.filter(({ fits }) => fits);
	return (
		fitting.find(({ role, status }) => trackerMacRole(role) && status === 'ok') ??
		fitting.find(({ node }) => node === nucNode) ??
		fitting[0]
	);
}

function pickedCli(item: TrackerModelItem, view: TrackerFleetView): string | undefined {
	const now = view.now();
	try {
		return pickTrackerModel(item, {
			now,
			claudePreferredUntil: trackerClaudePreferredUntil(view.machines.store, now),
			claudePreferredSince: trackerClaudePreferredSince(view.machines.store, now)
		}).rung.cli;
	} catch {
		return undefined;
	}
}

function launcherNodes(
	view: TrackerFleetView,
	{ project, onlyNode, allowNuc }: { project: string; onlyNode?: string; allowNuc: boolean },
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
				({ node, at, runner }) =>
					fresh(at) &&
					(!onlyNode || node === onlyNode) &&
					(node !== nucNode || (allowNuc && runner.automatic_enabled === true))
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
	return work.cli === 'claude' ? 'claude' : 'codex';
}
