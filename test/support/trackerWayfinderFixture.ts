import { addTrackerAdapterSource } from '../../src/services/projects-sessions/tracker-adapter-poll-service/manageTrackerAdapterSource';
import { trackerAdapterSourceInput } from '../../src/services/projects-sessions/tracker-adapter-poll-service/trackerAdapterSourceInput';
import type {
	TrackerWayfinderMap,
	TrackerWayfinderTicket
} from '../../src/services/projects-sessions/tracker-adapter-poll-service/readWayfinderIntake.types';
import { adapterEnabledAt, adapterFixture } from './trackerAdapterFixture';

export const wayfinderSourceId = 'wayfinder:example/widgets';

export function wayfinderTicket(
	number: number,
	type: string,
	overrides: Partial<TrackerWayfinderTicket> = {}
): TrackerWayfinderTicket {
	return {
		id: 1000 + number,
		number,
		title: `Ticket ${number}`,
		state: 'open',
		labels: [{ name: `wayfinder:${type}` }],
		assignees: [],
		html_url: `https://github.com/example/widgets/issues/${number}`,
		updated_at: new Date(12_000).toISOString(),
		issue_dependencies_summary: { blocked_by: 0 },
		...overrides
	};
}

export function wayfinderMap(tickets: TrackerWayfinderTicket[], notes = ''): TrackerWayfinderMap {
	return {
		number: 1,
		title: 'Wayfinder map',
		body: `## Destination\n\nShip.\n\n## Notes\n\n${notes}\n\n## Decisions so far\n`,
		html_url: 'https://github.com/example/widgets/issues/1',
		tickets
	};
}

export function wayfinderFixture(
	sourceOverrides: { target?: string; project?: string; max_concurrent?: string | number } = {}
) {
	const fixture = adapterFixture();
	let seq = 0;
	(fixture.service as unknown as { dependencies: { itemId: () => string } }).dependencies.itemId =
		() => `wf-${String(++seq).padStart(3, '0')}`;
	const target = sourceOverrides.target ?? 'example/widgets';
	const sourceId = `wayfinder:${target}`;
	addTrackerAdapterSource(fixture.service.owner(), {
		...trackerAdapterSourceInput(
			{
				type: 'wayfinder',
				target,
				agent: sourceOverrides.project ?? 'fixture',
				...(sourceOverrides.project && { project: sourceOverrides.project }),
				...(sourceOverrides.max_concurrent !== undefined && {
					max_concurrent: String(sourceOverrides.max_concurrent)
				})
			},
			adapterEnabledAt
		)
	});
	const items = () =>
		fixture.database
			.prepare(
				'SELECT id, title, status, owner, model, due, start, needs_daniel, resolved, question, options, schedule_off, schedule_hold_reason, adapter_instructions FROM items ORDER BY title'
			)
			.all() as Record<string, unknown>[];
	return { ...fixture, sourceId, rows: items, poll: () => fixture.service.poll(sourceId) };
}
