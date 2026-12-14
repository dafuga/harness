import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { TrackerItemReadRepository } from '../../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';
import { phoneReplicaRows } from '../../../../src/services/projects-sessions/tracker-phone-replica-service/phoneReplicaRows';
import { openPushAsks } from '../../../../src/services/projects-sessions/tracker-web-push-service/openPushAsks';
import { projectRow } from '../../src/lib/development-tooling/desktop-initialization/macTrackerInboxProjection';

const at = Date.UTC(2026, 10, 25, 12);
const question = 'Invented question?';
const options = [
	{ label: 'Yes', effect: 'Go on', recommended: true },
	{ label: 'No', effect: 'Stop' }
];

/** One open question of this agent in a real Tracker, as each place that shows it reads it. */
async function asked(agent: string) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-mac', { now: () => at });
	const items = new TrackerItemReadRepository(database, () => at);
	const api = new TrackerLocalApiService(store, items, { now: () => at });
	const send = (path: string, payload?: object) =>
		api.handle(
			new Request(`http://127.0.0.1:7700${path}`, {
				method: payload ? 'POST' : 'GET',
				headers: { 'x-tracker-as': 'fixture-actor' },
				...(payload && { body: JSON.stringify(payload) })
			})
		);
	const { id } = await (await send('/items', { title: 'Invented gate', agent })).json();
	expect((await send(`/items/${id}/flag`, { question, options })).status).toBe(200);
	const flagged = items.list({ flagged: '1' }, at);
	const hidden: { id: string }[] = await (await send('/hidden-items')).json();
	const result = {
		hub: hidden.every((item) => item.id !== id),
		inbox: projectRow(items.get(id)).ask?.question === question,
		push: openPushAsks(flagged).some(({ itemId }) => itemId === id),
		phone: Boolean(phoneReplicaRows(database, 'fixture-mac', at)[0]?.flag?.options)
	};
	database.close();
	return result;
}

it.each(['doc', 'claire', 'boating', 'coach', 'life-coach', 'recruiting'])(
	'a question from %s stays off the linked Hub and still reaches the Mac, phone and push',
	async (agent) => {
		expect(await asked(agent)).toEqual({ hub: false, inbox: true, push: true, phone: true });
	}
);

it.each(['personal', 'dad', 'family'])(
	'a question from %s is a needs-you nowhere',
	async (agent) => {
		expect(await asked(agent)).toEqual({ hub: false, inbox: false, push: false, phone: false });
	}
);

it('a question from a work agent is shown everywhere', async () => {
	expect(await asked('harness')).toEqual({ hub: true, inbox: true, push: true, phone: true });
});
