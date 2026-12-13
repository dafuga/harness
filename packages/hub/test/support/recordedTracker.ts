import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	formatHubDeliveredNote,
	formatHubMessageNote,
	formatHubReplyNote
} from '../../../../src/utils/projects-sessions/hubSessionMessages';
import type { RecordedTracker } from './recordedTracker.types';
export type { RecordedTracker } from './recordedTracker.types';

/**
 * A real Tracker reading of 2026-11-26 with every name and free text replaced: 49 items and 79
 * runs, 17 of them live on two computers. Each call returns a copy a test may change.
 */
export function recordedTracker(): RecordedTracker {
	const file = resolve(import.meta.dirname, 'recordedTracker.json');
	return JSON.parse(readFileSync(file, 'utf8')) as RecordedTracker;
}

/** Keep the recorded runs and their item joins. Add questions on separate items in live projects. */
export function seedHomeAsks(tracker: RecordedTracker, twoAsks = false) {
	for (const item of tracker.items) {
		if (item.agent === 'project-01') item.agent = 'cos';
		if (twoAsks && item.agent === 'project-05') item.agent = 'harbor';
	}
	const at = (minutes: number) =>
		new Date(Date.parse(tracker.recordedAt) - minutes * 60_000).toISOString();
	const task = { ...tracker.items[0], due: null, auto: null, needs_daniel: true };
	const chief = {
		...task,
		id: 'item-0',
		agent: 'cos',
		title: 'Review the Nudge production window',
		question: 'Approve the Nudge production window, Sat 09:00?',
		updated_at: at(15),
		options: [
			{
				label: 'Approve Saturday 09:00',
				effect: 'Schedules the production deploy for Saturday at 09:00.',
				recommended: true
			},
			{ label: 'Move to Monday', effect: 'Holds the deploy until Monday morning.' }
		],
		confirm: 'deploy'
	};
	const harbor = {
		...task,
		id: 'item-harbor',
		agent: 'harbor',
		title: 'Review Harbor release',
		question: 'Ship harbor?',
		updated_at: at(10),
		options: [
			{ label: 'Ship harbor now', effect: 'Merges and releases.', recommended: true },
			{ label: 'Hold harbor', effect: 'Waits a day.' }
		]
	};
	tracker.items.push(chief, ...(twoAsks ? [harbor] : []), chiefThread(tracker, at));
	tracker.machines.push(
		{ node: 'studio-mac', status: 'busy' },
		{ node: 'travel-mac', status: 'ok' }
	);
}

function chiefThread(tracker: RecordedTracker, at: (minutes: number) => string) {
	const id = 'chatcos234-1a2b3c4d';
	return {
		...tracker.items[0],
		id: 'chatcos234',
		agent: 'cos',
		kind: 'plan',
		title: 'Hub chat with Chief of Staff',
		status: 'open',
		due: null,
		auto: null,
		updated_at: at(1),
		notes_log: [
			{
				at: at(4),
				text: formatHubMessageNote(id, { kind: 'cos' }, 'Does staging include the voicemail path?')
			},
			{ at: at(3), text: formatHubDeliveredNote(id, 'chief-of-staff-channel') },
			{ at: at(2), text: formatHubReplyNote(id, 'Yes, voicemail and carrier-busy passed.') }
		]
	};
}

/** The three Tracker reads the Mac issues, answered from a recording. */
export function recordedTrackerFetch(tracker: RecordedTracker): typeof fetch {
	return (async (target: string | Request | URL) => {
		const path = new URL(String(target)).pathname;
		if (path === '/items') return Response.json(tracker.items);
		if (path === '/runs') return Response.json(tracker.runs);
		if (path === '/machines') return Response.json(tracker.machines);
		throw new Error(`unexpected Tracker read: ${path}`);
	}) as typeof fetch;
}

export const expectedComputerOrder = [
	'daniel-primary-mbp',
	'alpha-runner',
	'dcnuc3',
	'harbor-mbp-2',
	'studio-mac',
	'travel-mac',
	'grok-box'
];

/** Two live origin runs delegate work to the same computer. */
export function seedComputerWork(tracker: RecordedTracker) {
	const running = tracker.runs.filter((run) => run.state === 'running').slice(0, 2);
	tracker.machines.push(
		{ node: 'studio-mac', status: 'busy' },
		{ node: 'grok-box', status: 'offline' },
		{ node: 'travel-mac', status: 'ok' },
		{
			node: 'harbor-mbp-2',
			status: 'overloaded',
			reasons: ['5-min load 18 > 15 (1.5x 10 cores)', 'memory pressure is critical'],
			remote_runs: 2,
			remote_run_refs: running.map(({ node, id }) => ({ node, id })),
			cores: 10,
			load: [3.5, 18, 2],
			ram: { available_mb: 12288, total_mb: 65536, pressure: 'critical' },
			agents: { claude: 1, codex: 1, test_runners: 3, browsers: 0 },
			disks: [{ mount: '/', free_gb: 45.5 }]
		},
		{ node: 'alpha-runner', status: 'ok' },
		{
			node: 'dcnuc3',
			status: 'ok',
			cores: 8,
			load: [1.25, 1, 1],
			agents: { claude: 0, codex: 1, test_runners: 1, browsers: 0 }
		},
		{ node: 'daniel-primary-mbp', status: 'ok' }
	);
	return running.map((run) => tracker.items.find((item) => item.id === run.item_id)!.title);
}

/** Add an item paused for one hour from the recorded Tracker snapshot. */
export function seedLaunchPause(tracker: RecordedTracker) {
	tracker.items.push(
		Object.assign(
			{
				...tracker.items[0],
				id: 'paused-fixture',
				title: 'Waiting on CI maintenance',
				status: 'open',
				due: null,
				auto: null
			},
			{
				schedule_off: true,
				schedule_hold: {
					reason: 'Automatic launch paused by operator',
					until: new Date(Date.parse(tracker.recordedAt) + 3_600_000).toISOString()
				}
			}
		)
	);
}
