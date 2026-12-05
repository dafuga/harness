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

export function wayfinderFixture() {
	const fixture = adapterFixture();
	addTrackerAdapterSource(fixture.service.owner(), {
		...trackerAdapterSourceInput(
			{ type: 'wayfinder', target: 'example/widgets', agent: 'fixture' },
			adapterEnabledAt
		)
	});
	const items = () =>
		fixture.database
			.prepare(
				'SELECT title, status, owner, model, due, schedule_off, schedule_hold_reason, adapter_instructions FROM items ORDER BY title'
			)
			.all() as Record<string, unknown>[];
	return { ...fixture, rows: items, poll: () => fixture.service.poll(wayfinderSourceId) };
}
