import { expect, test } from 'vitest';
import { RemoteFailure } from '../../../../remote/src/index';
import { at, ask, answer, message, links } from '../../support/linkedComputers';

const reminderAt = '2026-12-15T09:00:00.000Z';
const reminders = (itemIds: string[], changedAt = at) => ({
	version: 1,
	status: 'ready',
	readAt: at,
	changedAt,
	total: itemIds.length,
	reminders: itemIds.map((itemId) => ({
		itemId,
		title: 'Invented reminder',
		at: reminderAt,
		repeats: null,
		updatedAt: at
	}))
});

test('of two synced computers the one with the newest change is shown whole', async () => {
	const newer = '2026-12-14T10:00:00.000Z';
	const { service } = links([
		async () => reminders(['finished', 'kept']),
		async () => reminders(['kept'], newer)
	]);
	expect(await service.reminders()).toMatchObject({
		state: 'ready',
		answered: 2,
		value: { total: 1, changedAt: newer, reminders: [{ itemId: 'kept' }] }
	});
});

test('each operation is its own request, and only equal ones share an answer', async () => {
	const task = { version: 1, status: 'ready', readAt: at, changedAt: at, task: null };
	const { service, made } = links([async () => task]);
	const read = await Promise.all([
		service.taskDetail('one'),
		service.taskDetail('one'),
		service.taskDetail('two')
	]);
	expect(read[0]).toMatchObject({ state: 'ready', value: { task: null } });
	expect(made[0].request.mock.calls.map((call) => (call as unknown[]).slice(1, 3))).toEqual([
		['homeTaskDetail', { version: 1, itemId: 'one' }],
		['homeTaskDetail', { version: 1, itemId: 'two' }]
	]);
});

test('an older Mac app still answers the reads it has', async () => {
	const { service, made } = links([async () => answer([ask('a')])]);
	made[0].request.mockImplementation((async (_host: string, method: string) => {
		if (method !== 'homeOpenAsks') throw new RemoteFailure('method-denied');
		return answer([ask('a')]);
	}) as never);
	expect(await service.tasksBoard()).toEqual({ state: 'update-app' });
	expect(await service.openAsks()).toMatchObject({ state: 'ready' });
	expect(await service.plans()).toEqual({ state: 'update-app' });
	expect(made[0].close).not.toHaveBeenCalled();
	expect(await service.send(message('a'))).toMatchObject({ status: 'sent' });
});

test('a reminder tap goes only to a computer that shows that reminder at that time', async () => {
	const { service, made } = links([async () => reminders(['plant'])]);
	const tap = message('plant', {
		agentId: 'personal',
		kind: 'reminder-done',
		question: null,
		option: undefined,
		text: 'Done',
		armed: reminderAt
	});
	expect(await service.send(tap)).toBeNull();
	await service.reminders();
	expect(await service.send({ ...tap, armed: at })).toBeNull();
	expect(await service.send(tap)).toMatchObject({ status: 'sent' });
	expect(made[0].chat).toHaveBeenCalledTimes(1);
});

test('projectParts picks the freshest linked computer, filters unreadable parts, and scopes projectId', async () => {
	const newer = '2026-12-26T10:00:00.000Z';
	const projectReply = (changedAt: string, partId: string, badPart?: unknown) => ({
		version: 1,
		status: 'ready',
		readAt: at,
		changedAt,
		total: 1,
		projects: [
			{
				id: 'harness',
				name: 'Harness',
				branch: 'main',
				commit: 'abcdef1234567890abcdef1234567890abcdef12',
				parts: [
					{
						id: partId,
						title: partId,
						category: 'Pages',
						status: 'verified',
						summary: 'Live part'
					},
					...(badPart ? [badPart] : [])
				]
			}
		]
	});
	const { service, made } = links([
		async () => projectReply(at, 'OlderPage'),
		async () => projectReply(newer, 'FreshPage', { id: '', category: 'Invalid' })
	]);
	const result = await service.projectParts('harness');
	expect(result).toMatchObject({
		state: 'ready',
		answered: 2,
		value: {
			changedAt: newer,
			unreadable: 1,
			projects: [{ id: 'harness', parts: [{ id: 'FreshPage', category: 'Pages' }] }]
		}
	});
	expect(made[0].request.mock.calls.map((call) => (call as unknown[]).slice(1, 3))).toEqual([
		['homeProjectParts', { version: 1, projectId: 'harness' }]
	]);
});
