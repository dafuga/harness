import { expect, test } from 'vitest';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { taskTypeText } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeStatusText';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';

const now = Date.parse('2026-11-28T20:00:00Z');
const item = {
	id: 'synthetic01',
	title: 'Coordinate the synthetic push',
	agent: 'synthetic-project',
	status: 'in_progress',
	kind: 'task',
	updated_at: '2026-11-28T19:00:00.000Z',
	task_type: 'coordinator'
};

async function sources(row: object) {
	return readTrackerSources(
		async (input) => Response.json(String(input).includes('/items') ? [row] : []),
		true
	);
}

test('Home carries each task type to the agent and its job rows', async () => {
	const read = await sources(item);
	const snapshot = buildHomeSnapshot(read, noProviders, now);
	const liveOverview = buildHomeLiveOverview(read, now);
	const sent = parseLinkedHome(JSON.parse(JSON.stringify({ ...snapshot, liveOverview })));
	expect(sent.agents[0].taskType).toBe('coordinator');
	expect('liveOverview' in sent && sent.liveOverview.projects[0].rows[0].taskType).toBe(
		'coordinator'
	);
	expect(taskTypeText('coordinator')).toBe('coordinator task');
});

test('an older Tracker without task types still reads, and shows no label', async () => {
	const snapshot = buildHomeSnapshot(
		await sources({ ...item, task_type: undefined }),
		noProviders,
		now
	);
	expect(snapshot.agents[0].taskType).toBeNull();
	expect(taskTypeText(null)).toBeNull();
});
