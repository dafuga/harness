import { expect, test } from 'vitest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTaskDetail } from '../../../reports/src/lib/projects-sessions/hub-home/readTaskDetail';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { parseTaskDetail } from '../../src/routes/api/hub-home/linkedReadPayload';

const now = Date.parse('2026-12-19T20:00:00Z');
const mapUrl = 'https://github.com/dafuga/harness/issues/968';

function rawItem(overrides: Record<string, unknown> = {}) {
	return {
		id: 'mapitem01',
		title: 'Wayfinder map: task cards show map ticket progress',
		agent: 'harness',
		project: 'harness',
		status: 'in_progress',
		kind: 'task',
		updated_at: '2026-12-19T19:00:00.000Z',
		...overrides
	};
}

async function projectLinked(items: object[]) {
	const sources = await readTrackerSources(
		async (input) => Response.json(String(input).includes('/items') ? items : []),
		true
	);
	const snapshot = buildHomeSnapshot(sources, noProviders, now);
	const liveOverview = buildHomeLiveOverview(sources, now);
	const linked = parseLinkedHome(JSON.parse(JSON.stringify({ ...snapshot, liveOverview })));
	if (!('liveOverview' in linked) || !linked.liveOverview) {
		throw new Error('Expected liveOverview in linked Home payload');
	}
	return { sources, liveOverview: linked.liveOverview };
}

test('carries linked map URL and counts through Home snapshot, board card, and task detail', async () => {
	const mapProgress = {
		done: 2,
		total: 4,
		working: 1,
		blocked: 1,
		checkedAt: '2026-12-19T19:58:00.000Z',
		error: null,
		failedAt: null
	};
	const { sources, liveOverview } = await projectLinked([rawItem({ map: mapUrl, mapProgress })]);
	expect(sources.items[0].map).toBe(mapUrl);
	expect(sources.items[0].mapProgress).toEqual(mapProgress);

	const row = liveOverview.projects[0].rows[0];
	const card = liveOverview.board?.cards[0];
	expect(row.map).toBe(mapUrl);
	expect(row.mapProgress).toEqual(mapProgress);
	expect(card?.map).toBe(mapUrl);
	expect(card?.mapProgress).toEqual(mapProgress);
	expect(card?.row.map).toBe(mapUrl);
	expect(card?.row.mapProgress).toEqual(mapProgress);

	const detail = await readTaskDetail({ sources: async () => sources, now: () => now });
	const parsedDetail = parseTaskDetail(JSON.parse(JSON.stringify(detail)));
	expect(parsedDetail?.task?.card.map).toBe(mapUrl);
	expect(parsedDetail?.task?.card.mapProgress).toEqual(mapProgress);
});

test('omits map and mapProgress for items without a linked map', async () => {
	const { sources, liveOverview } = await projectLinked([
		rawItem({ map: null, mapProgress: null })
	]);
	expect(sources.items[0]).not.toHaveProperty('map');
	expect(sources.items[0]).not.toHaveProperty('mapProgress');

	const row = liveOverview.projects[0].rows[0];
	const card = liveOverview.board?.cards[0];
	expect(row).not.toHaveProperty('map');
	expect(row).not.toHaveProperty('mapProgress');
	expect(card).not.toHaveProperty('map');
	expect(card).not.toHaveProperty('mapProgress');
});

test('keeps stale counts, checkedAt, and failure note when the latest map read failed', async () => {
	const staleProgress = {
		done: 3,
		total: 5,
		working: 1,
		blocked: 0,
		checkedAt: '2026-12-19T18:30:00.000Z',
		error: 'GitHub API 503 Service Unavailable',
		failedAt: '2026-12-19T19:59:00.000Z'
	};
	const { liveOverview } = await projectLinked([
		rawItem({ map: mapUrl, mapProgress: staleProgress })
	]);
	const card = liveOverview.board?.cards[0];
	expect(card?.map).toBe(mapUrl);
	expect(card?.mapProgress).toEqual(staleProgress);
});

test('linked Home counts visible Harness tasks by exact part without publishing claims', async () => {
	const { projectPartWork } =
		await import('../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory');
	const item = (id: string, changes = {}) =>
		rawItem({ id, title: 'TasksPage and TasksPage', ...changes });
	const area_claim =
		'Area claim on dafuga/harness by active (mac): packages/hub/src/components/shared-primitives/TaskCard.svelte, packages/hub/src/lib/factories/TasksFactory.ts';
	const { sources } = await projectLinked([
		item('active', { area_claim }),
		item('queued', { status: 'open', title: 'TaskCard and OtherTasksPage' }),
		item('done', { status: 'done' }),
		item('secret', { sensitive: true }),
		item('deleted', { deleted: true }),
		item('ignored', { status: 'ignored' }),
		item('foreign', { project: 'Other' }),
		item('substring', { title: 'NotTasksPage and TaskCardExtra' })
	]);
	sources.runs = [1, 2].map((id) => ({
		id,
		item_id: 'active',
		node: 'mac',
		ended_at: null,
		state: 'running'
	}));
	const home = parseLinkedHome(buildHomeSnapshot(sources, noProviders, now));
	const directory = home.projectDirectory!;
	const project = directory.find((entry) => entry.name === 'harness')!;
	expect(project, 'Current part work').toHaveProperty('partWork');
	expect(JSON.stringify(directory)).not.toContain('packages/');
	expect(project.partWork).toHaveLength(3);
	const other = { ...project, name: 'Harness', partWork: [] };
	const work = projectPartWork([other, ...directory]);
	expect(work?.size, 'Exact Tracker identity').toBe(3);
	expect(projectPartWork([project, project])).toBeUndefined();
	expect(projectPartWork([other])).toBeUndefined();
	expect(work?.get('TasksPage')).toEqual({ running: 1, queued: 0 });
	expect(work?.get('TaskCard')).toEqual({ running: 1, queued: 1 });
	expect(work?.get('TasksFactory')).toEqual({ running: 1, queued: 0 });
	expect(projectPartWork([{ ...project, partWork: undefined }])).toBeUndefined();
	expect(projectPartWork(directory.filter((entry) => entry !== project))).toBeUndefined();
});
