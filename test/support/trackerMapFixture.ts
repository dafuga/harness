import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerGithubMapTicket } from '../../src/services/projects-sessions/TrackerMapProgressService.types';
import type { TrackerMapLink } from '../../src/utils/projects-sessions/trackerMapLink.types';

export const fixtureMap = 'https://github.com/example/widgets/issues/900';
export const otherMap = 'https://github.com/example/widgets/issues/950';

/** Deterministic sub-issues for map #900: two done, one dropped, one blocked, two working. */
export function mapTickets(): TrackerGithubMapTicket[] {
	const ticket = (number: number, fields: Partial<TrackerGithubMapTicket> = {}) => ({
		number,
		state: 'open' as const,
		state_reason: null,
		assignees: [],
		issue_dependencies_summary: { blocked_by: 0 },
		...fields
	});
	return [
		ticket(901, { state: 'closed', state_reason: 'completed' }),
		ticket(902, { state: 'closed', state_reason: 'completed' }),
		ticket(903, { state: 'closed', state_reason: 'not_planned' }),
		ticket(904, { assignees: [{ login: 'fixture-dev' }] }),
		ticket(905),
		ticket(906, { issue_dependencies_summary: { blocked_by: 1 } }),
		ticket(907)
	];
}

/** A runtime whose GitHub map reads come from in-memory fixtures; nothing reaches the network. */
export function mapProgressFixture(options: { owner?: string; manual?: boolean } = {}) {
	const feed = {
		now: Date.parse('2026-12-05T12:00:00.000Z'),
		tickets: new Map<number, TrackerGithubMapTicket[]>([[900, mapTickets()]]),
		fail: false
	};
	const readMapTickets = vi.fn(async (map: Readonly<TrackerMapLink>) => {
		if (feed.fail) throw Object.assign(new Error('synthetic provider body'), { status: 502 });
		return feed.tickets.get(map.number) ?? [];
	});
	const runtime = new TrackerNativeRuntimeService(new DatabaseSync(':memory:'), {
		node: 'fixture-owner',
		role: 'spoke',
		now: () => feed.now,
		adapter: {
			lease: { owner: options.owner ?? 'fixture-owner', tryAcquire: () => () => {} },
			provider: {
				readIssues: async function* () {},
				readTimeline: async () => [],
				readMapTickets
			},
			redactText: (text) => text,
			now: () => feed.now,
			manual: options.manual
		}
	});
	const call = async (method: string, path: string, body?: unknown) => {
		const init = body === undefined ? { method } : { method, body: JSON.stringify(body) };
		const response = await runtime.items.handle(new Request(`http://fixture.invalid${path}`, init));
		return { status: response.status, body: await response.json() };
	};
	const add = async (fields: Record<string, unknown>) => {
		const added = await call('POST', '/items', { agent: 'fixture', ...fields });
		if (added.status !== 200 && added.status !== 201) throw new Error(JSON.stringify(added));
		return added.body.id as string;
	};
	const tick = () => runtime.maps!.tick(new AbortController().signal);
	return { runtime, feed, readMapTickets, call, add, tick };
}
