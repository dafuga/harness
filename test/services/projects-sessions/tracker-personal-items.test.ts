import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerPrivateName } from '../../../src/utils/projects-sessions/trackerUnattendedHold';
import { trackerReminderGroup } from '../../../src/utils/projects-sessions/trackerUpcomingReminder';

const names = [
	'personal',
	'dad',
	'family',
	'doc',
	'claire',
	'boating',
	'coach',
	'life-coach',
	'recruiting'
];

test('one list decides what stays off the Hub, however the name is written', () => {
	const other = ['Personal list', 'personal-home', 'Life Coach', 'life_coach', ' DAD '];
	for (const agent of [...names, ...other]) {
		expect(trackerPrivateName(agent)).toBe(true);
		expect(trackerReminderGroup({ agent, status: 'open' })).toBe('personal');
	}
	for (const agent of ['harness', 'docs', 'personality', 'recruiting-app', 'cos', '', null])
		expect(trackerPrivateName(agent)).toBe(false);
});

test('the local Tracker hides a personal agent, a personal project and all below them', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-mac');
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database));
	const add = (itemId: string, fields: object) =>
		store.appendLocal({
			itemId,
			fields: { title: `Invented ${itemId}`, status: 'open', agent: 'harness', ...fields }
		});
	add('shown', { project: 'Harness' });
	const hidden = names.flatMap((name, index) => [
		...[`agent${index}`, `project${index}`].map((id) => {
			add(id, id.startsWith('agent') ? { agent: name } : { project: name.toUpperCase() });
			return id;
		}),
		...[`agent${index}`, `project${index}`].flatMap((id) => {
			add(`${id}step`, { parent: id });
			add(`${id}part`, { parent: `${id}step`, project: 'Harness' });
			return [`${id}step`, `${id}part`];
		})
	]);
	const response = await api.handle(new Request('http://127.0.0.1:7700/hidden-items'));
	const rows = (await response.json()) as { id: string; secret: boolean }[];
	expect(rows.map(({ id }) => id).sort()).toEqual(hidden.sort());
	expect(rows.every(({ secret }) => secret)).toBe(true);
	database.close();
});
