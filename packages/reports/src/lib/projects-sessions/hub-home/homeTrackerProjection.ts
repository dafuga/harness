// @harness-uid u_3fnmp7mnr4
import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import design from './hubContracts.json' with { type: 'json' };
import { listHomeReminders } from './homeReminders';
import { homeText, openQuestion } from './homeTrackerText';
import { projectOverviewSnapshot } from '../project-overview/projectOverviewSnapshot';
import type {
	TrackerItemRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';
import type {
	HomeAgent,
	HomePlan,
	HomeProviderReadings,
	HomeTrackerProject,
	OwnerHomeSnapshot
} from './hubHome.types';
import { buildHomeAgents } from './homeTrackerAgents';
import { listHomeSchedule } from './homeSchedule';
import { buildHomeOpenAsks } from './homeOpenAsks';
import { homeProviderReadingIsStale } from './homeProviderPayload';
import { cosChatTitle } from './homeTrackerThread';
import { trackerStructuredAsk } from '../../../../../../src/utils/projects-sessions/trackerStructuredAsk';

export const noProviders: HomeProviderReadings = { routines: null, quota: null };

function compareRecent(left: TrackerItemRecord, right: TrackerItemRecord) {
	return Date.parse(right.updated_at) - Date.parse(left.updated_at);
}

/** Chief of Staff's Hub chat is a conversation, shown in its own box, not a plan. */
function isListedPlan(item: TrackerItemRecord) {
	return item.kind === 'plan' && !(item.agent === 'cos' && item.title === cosChatTitle);
}

/** @pure How many plans there are, also when the list is cut. */
export function countPlans(items: TrackerItemRecord[]) {
	return items.filter(isListedPlan).length;
}

/** @pure The plans, newest change first, each with its steps. */
export function listPlans(items: TrackerItemRecord[]): HomePlan[] {
	return items
		.filter(isListedPlan)
		.sort(compareRecent)
		.slice(0, 65)
		.map((plan) => {
			const steps = items
				.filter((item) => item.parent === plan.id)
				.map((item) => ({
					id: item.id,
					title: homeText(item.title, 500) ?? 'Untitled step',
					done: item.status === 'done'
				}));
			return {
				id: plan.id,
				title: homeText(plan.title, 500) ?? 'Untitled plan',
				project: homeText(plan.agent, 200),
				state: planState(plan),
				stage: plan.stage ?? undefined,
				planning: plan.planning,
				updatedAt: new Date(plan.updated_at).toISOString(),
				total: steps.length,
				done: steps.filter((step) => step.done).length,
				steps: steps.sort((left, right) => Number(left.done) - Number(right.done)).slice(0, 12)
			};
		});
}

function planState(item: TrackerItemRecord): HomePlan['state'] {
	if (item.status === 'done') return 'done';
	if (item.status === 'in_progress') return 'in-progress';
	if (openQuestion(item) || item.status === 'blocked') return 'in-review';
	return item.resolved && item.answer ? 'approved' : 'draft';
}

/** @pure Items that may be displayed: never a deleted, sensitive or ignored one. */
export function visibleTrackerItems(sources: Pick<TrackerSources, 'items'> | null) {
	return (
		sources?.items.filter(
			(item) => !item.deleted && !item.sensitive && item.status !== 'ignored'
		) ?? []
	);
}

export function buildHomeSnapshot(
	sources: TrackerSources | null,
	providers: HomeProviderReadings,
	now: number
): OwnerHomeSnapshot {
	const shown = visibleTrackerItems(sources);
	const items = shown.filter((item) => !trackerPersonalAgent(item.agent));
	const overview = sources
		? projectOverviewSnapshot(sources, now)
		: { status: 'unavailable' as const };
	const agents: HomeAgent[] = sources ? buildHomeAgents(overview, { ...sources, items }) : [];
	return {
		overview,
		...(sources?.providerPreference && { providerPreference: sources.providerPreference }),
		...(sources && {
			projectDirectory: listTrackerProjects(items, sources, now),
			reminders: listHomeReminders(shown, now)
		}),
		agents,
		openAsks: buildHomeOpenAsks(items),
		plans: listPlans(items),
		...listHomeSchedule(
			{ items, runs: sources?.runs ?? [] },
			homeProviderReadingIsStale(providers.routinesReadAt, now) ? [] : (providers.routines ?? []),
			now
		),
		providers
	};
}

function listTrackerProjects(
	items: TrackerItemRecord[],
	sources: TrackerSources,
	now: number
): HomeTrackerProject[] {
	const groups = new Map<string, TrackerItemRecord[]>();
	for (const item of items) {
		const name = homeText(item.project || item.agent, 200);
		if (!name) continue;
		const rows = groups.get(name) ?? [];
		rows.push(item);
		groups.set(name, rows);
	}
	return [...groups]
		.map(([name, rows]): HomeTrackerProject => {
			const needsYou = rows.filter(trackerStructuredAsk).length;
			const state = needsYou ? 'needs-you' : trackerProjectState(rows);
			const project: HomeTrackerProject = { name, state, needsYou };
			if (name.toLowerCase() === 'harness') project.partWork = partWork(rows, sources, now);
			return project;
		})
		.sort((left, right) => right.needsYou - left.needsYou || left.name.localeCompare(right.name));
}

function trackerProjectState(rows: TrackerItemRecord[]): HomeTrackerProject['state'] {
	if (rows.some(({ status }) => status === 'blocked')) return 'blocked';
	if (rows.some(({ status }) => status === 'in_progress')) return 'active';
	return rows.every(({ status }) => status === 'done') ? 'done' : 'quiet';
}

const hubParts = new Set([
	...Object.keys(design.contracts),
	...Object.values(design.pages).map(({ name }) => (name === 'Sign-in' ? 'SignIn' : name) + 'Page')
]);

// Use only an exact contract identifier or a current source file claim. Never send raw paths.
function itemParts(item: TrackerItemRecord) {
	const ids = new Set(item.title.match(/[A-Za-z0-9_]+/g) ?? []);
	const prefix = 'Area claim on dafuga/harness by ' + item.id + ' (';
	if (item.area_claim?.startsWith(prefix)) {
		for (const file of item.area_claim.split('): ').slice(1).join('): ').split(', ')) {
			const match = file.match(
				/^packages\/(?:hub|reports|desktop)\/src\/(?:[\w.-]+\/)*([A-Za-z]+)\.(?:svelte|ts)$/
			);
			if (match) ids.add(match[1]);
		}
	}
	return [...ids].filter((id) => hubParts.has(id));
}

function partWork(items: TrackerItemRecord[], sources: TrackerSources, now: number) {
	const offline = new Set(
		sources.machines.filter((m) => m.status === 'offline').map((m) => m.node)
	);
	const running = new Set(
		sources.runs
			.filter(
				(run) => run.state === 'running' && run.ended_at === null && !offline.has(run.node ?? '')
			)
			.map((run) => run.item_id)
	);
	const totals = new Map<string, { id: string; queued: number; running: number }>();
	for (const item of items) {
		if (
			item.status === 'done' ||
			item.unknownStatus ||
			item.scheduleOff ||
			(item.parkedUntil && Date.parse(item.parkedUntil) > now)
		)
			continue;
		for (const id of itemParts(item)) {
			const total = totals.get(id) ?? { id, queued: 0, running: 0 };
			if (running.has(item.id)) total.running++;
			else total.queued++;
			totals.set(id, total);
		}
	}
	return [...totals.values()];
}
