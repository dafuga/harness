import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import type {
	HomePlanState,
	HomeRun,
	OwnerHomeSnapshot
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import {
	recordedTracker,
	recordedTrackerFetch,
	seedHomeAsks
} from '../../test/support/recordedTracker';
import type { HomeFixtureState, MockupHomeData } from './hub-home-fixture.types';

import { at, homeClock, quotas } from './hub-home-fixture-quota';
export { homeClock } from './hub-home-fixture-quota';

const fixtures = createContext({ window: {} });
runInContext("Object.defineProperty(globalThis, 'HH', { get: () => window.HH })", fixtures);
for (const file of [
	resolve(import.meta.dirname, '../../../../specification/designs/hub-home/mockup/data.js'),
	resolve(import.meta.dirname, '../../../../specification/designs/hub-home/mockup/data-work.js'),
	resolve(import.meta.dirname, '../../../../specification/designs/hub-home/mockup/data-busy.js'),
	resolve(import.meta.dirname, '../../../../specification/designs/hub-home/mockup/data-quota.js')
]) {
	runInContext(readFileSync(file, 'utf8'), fixtures, { filename: file, timeout: 1000 });
}

export function mockup(state: HomeFixtureState): MockupHomeData {
	return fixtures.window.HH.data[
		state === 'loading' || state === 'unavailable' ? 'default' : state
	];
}

// The design schedule and quota reset dates use a fixed Saturday. Move the whole
// reading together so that elapsed times, overdue work and recent completions agree.
function trackerReading(mode: HomeFixtureState, twoAsks: boolean) {
	const tracker = recordedTracker();
	if (mode === 'empty') return { recordedAt: at(), items: [], runs: [], machines: [] };
	const offset = homeClock - Date.parse(tracker.recordedAt);
	tracker.recordedAt = at();
	const shift = (time: string) => new Date(Date.parse(time) + offset).toISOString();
	for (const item of tracker.items) {
		item.created_at = shift(item.created_at);
		item.updated_at = shift(item.updated_at);
		if (item.due) item.due = shift(item.due);
	}
	for (const run of tracker.runs) {
		if (run.started_at !== null) run.started_at += offset;
		if (run.ended_at !== null) run.ended_at += offset;
		if (run.queued_at !== null) run.queued_at += offset;
	}
	seedHomeAsks(tracker, twoAsks || mode === 'busy');
	return tracker;
}

const planState: Record<string, HomePlanState> = {
	draft: 'draft',
	review: 'in-review',
	approved: 'approved',
	active: 'in-progress',
	done: 'done'
};

function daysFromSaturday(day: string) {
	if (day === 'Today') return 0;
	if (day === 'Tomorrow') return 1;
	return day.startsWith('Mon') ? 2 : 10;
}

function scheduled(data: MockupHomeData): HomeRun[] {
	return data.scheduled.map((run, index) => {
		const days = daysFromSaturday(run.day);
		const [hours, minutes] = run.time.split(':').map(Number);
		return {
			id: `run-${index}`,
			title: run.title,
			agent: run.agent,
			machine: run.machine,
			at: at(days * 1440 + hours * 60 + minutes - 1350),
			source: index % 3 === 1 ? 'claude' : 'tracker',
			recurring: run.repeat !== 'Once',
			paused: Boolean(run.paused)
		};
	});
}

export async function homeData(
	mode: HomeFixtureState,
	twoAsks = false
): Promise<OwnerHomeSnapshot> {
	const data = mockup(mode);
	const tracker = trackerReading(mode, twoAsks);
	const sources = await readTrackerSources(recordedTrackerFetch(tracker), true);
	const snapshot = buildHomeSnapshot(sources, noProviders, homeClock);
	const schedule = scheduled(data);
	return {
		...snapshot,
		plans: data.plans.map((plan, index) => ({
			id: `plan-${index}`,
			title: plan.title,
			project: plan.project,
			state: planState[plan.status],
			updatedAt: at(-20),
			done: plan.done,
			total: plan.steps,
			steps: [
				'Review current behavior',
				'Implement the approved design',
				'Verify all viewports',
				'Record evidence'
			].map((title, pos) => ({ id: `step-${pos}`, title, done: pos < plan.done }))
		})),
		scheduled: schedule,
		providers: {
			routines: schedule.filter((run) => run.source === 'claude'),
			routinesReadAt: at(-2),
			quota: quotas(data)
		}
	};
}

/** Hosted snapshots also exercise compatibility with older Mac publishers. */
export async function hostedHomeData(mode: HomeFixtureState, twoAsks = false) {
	const snapshot = await homeData(mode, twoAsks);
	// Project recovery and empty-state scenarios use the original project list.
	if (mode === 'unavailable' || mode === 'empty') delete snapshot.projectDirectory;
	// These scenarios edit the agent question between reads. Busy and linked
	// readings use the newer publisher's independent list of open asks.
	if (mode === 'default') delete snapshot.openAsks;
	if (mode === 'busy') snapshot.providers.routinesReadAt = at(-180);
	if (mode === 'empty') snapshot.providers.quota = null;
	return snapshot;
}
