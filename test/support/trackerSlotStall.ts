import { expect } from 'vitest';
import { codexComposer, composer } from './trackerSlotFixture';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

const minute = 60_000;
const item = 'later00001';
const pane = 'auto-later0-r2';

export async function verifyBusyRunStall(hub: TrackerSlotFixture) {
	const alerts = () =>
		hub.runtime
			.watchdog!.alerts()
			.filter(({ item_id, kind }) => item_id === item && kind === 'run-stall');
	await hub.request(`/items/${item}/start`);
	hub.screen(pane, '✻ Checking candidate (esc to interrupt)\n' + composer());
	hub.change(pane, { y: 2 });
	const progress = new Date(hub.now()).toISOString();
	await hub.request(`/items/${item}/note`, { text: 'Waiting on the exact shared check' });
	await hub.advance(29 * minute);
	expect(alerts()).toEqual([]);
	await hub.advance(minute);
	expect
		.soft(alerts())
		.toEqual([expect.objectContaining({ reason: expect.stringContaining(progress) })]);
	expect.soft(alerts()[0]?.reason).toContain('waiting on the exact or shared check');
	expect.soft(hub.tmuxInput()).toContain('standing landing route');
	await hub.advance(minute);
	expect.soft(hub.tmuxInput().match(/standing landing route/g) ?? []).toHaveLength(1);

	await hub.request(`/items/${item}/note`, {
		text: 'Local validation passed; preparing the candidate.'
	});
	await hub.advance(minute);
	expect(alerts()).toEqual([]);

	await hub.request(`/items/${item}/priority`, { priority: 'urgent' });
	await hub.advance(14 * minute);
	expect.soft(alerts()).toHaveLength(1);
	await hub.request(`/items/${item}/note`, { text: 'Continuing from the clean focused checks.' });
	await hub.advance(minute);
	expect(alerts()).toEqual([]);

	await hub.request(`/items/${item}/note`, {
		text: 'Shared check failed on fixture for candidate. 0 executed, 0 reused. setup:3 timeout.'
	});
	await hub.advance(minute);
	expect.soft(alerts()).toEqual([
		expect.objectContaining({
			reason: expect.stringContaining('recorded setup or infrastructure blocker')
		})
	]);
	expect.soft(hub.tmuxInput().match(/standing landing route/g) ?? []).toHaveLength(1);
}

export async function verifyLiveAnswerDelivery(hub: TrackerSlotFixture) {
	for (const [item, model, prompt] of [
		['liveclaude', 'claude-sonnet-5-5:high', '✻ Working (esc to interrupt)\n' + composer()],
		['livecodex0', 'gpt-6.2-sol:medium', codexComposer('fixture echoes submission')]
	]) {
		hub.queue(item, model);
		await hub.advance(5_000);
		await hub.request(`/items/${item}/start`);
		await hub.request(`/items/${item}/flag`, {
			question: 'Choose the synthetic region',
			options: [
				{ label: 'First region', detail: 'Use the first synthetic region' },
				{ label: 'Second region', detail: 'Use the second synthetic region' }
			]
		});
		await hub.request(
			`/items/${item}/answer`,
			item === 'liveclaude' ? { answer: 'Synthetic free text' } : { option: 1 },
			'Chief of Staff'
		);
		const name = hub.panes().find((pane) => pane.startsWith(`auto-${item.slice(0, 6)}-`))!;
		expect(name).toBeDefined();
		hub.change(name, {
			y: item === 'liveclaude' ? 2 : 1,
			command: item === 'liveclaude' ? 'claude' : 'codex'
		});
		hub.screen(name, prompt);
		await hub.advance(15_000);
		expect
			.soft(hub.runtime.watchdog!.alerts())
			.not.toContainEqual(expect.objectContaining({ item_id: item, kind: 'answer-delivery' }));
		expect
			.soft(hub.tmuxInput().match(new RegExp(`Tracker answer for item ${item}`, 'g')) ?? [])
			.toHaveLength(1);
		const notes = hub.database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all(item);
		expect
			.soft(notes.map(({ text }) => text))
			.toContainEqual(expect.stringContaining(`delivered to ${name}`));
		await hub.request(`/items/${item}/done`);
		await hub.advance(minute);
	}
}
