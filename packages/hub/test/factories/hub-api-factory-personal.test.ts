import { expect, onTestFinished, test, vi } from 'vitest';
import { sessionRecord } from '../support/authStoreContract';
import * as overviewPolicy from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';

test.each([
	['another actor', 'other', 'projects', 403],
	['project-only owner', 'owner', 'project:example', 403],
	['workspace owner', 'owner', 'projects', 503]
] as const)(
	'Tasks personal route isolates an attempted task write for %s',
	async (_label, actorId, resource, status) => {
		const { GET, POST } = await import('../../src/routes/api/hub-personal/+server');
		const actor = { ...sessionRecord().actor, id: actorId };
		const sessions = vi.spyOn(overviewPolicy, 'overviewSessions').mockReturnValue({
			resolve: async () => sessionRecord({ actor, resource })
		});
		onTestFinished(() => sessions.mockRestore());
		const platform = {
			env: { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: 'owner', HARNESS_PERSONAL_MOCK: '0' }
		} as App.Platform;
		const url = 'https://hub.example/api/hub-personal';
		const request = new Request(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'task-create', scope: 'personal', title: 'Private errand' })
		});
		const write = await POST({ request, platform });
		expect(write.status).toBe(status);
		expect(request.bodyUsed).toBe(false);
		expect(await write.json()).toEqual({
			error: status === 403 ? 'forbidden' : 'personal-unavailable'
		});
		const read = await GET({ request: new Request(url), platform });
		expect(read.status).toBe(status === 403 ? 403 : 200);
		expect(read.headers.get('cache-control')).toContain('no-store');
		if (status === 403) expect(await read.json()).toEqual({ error: 'forbidden' });
		else expect(await read.json()).toMatchObject({ mock: false, replyTasks: [], reminders: [] });
	}
);
