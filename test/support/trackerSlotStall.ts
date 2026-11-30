import {
	managedDispatchRuns,
	persistDispatchRun
} from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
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
	const agy = [
		'Working (esc to interrupt)',
		'────────────',
		'> ',
		'────────────',
		'esc to interrupt'
	].join('\n');
	for (const [item, model, prompt, command, y] of [
		[
			'liveclaude',
			'claude-sonnet-5-5:high',
			'✻ Working (esc to interrupt)\n' + composer(),
			'claude',
			2
		],
		['livecodex0', 'gpt-6.2-sol:medium', codexComposer('• Working (esc to interrupt)'), 'codex', 1],
		['livegemini', 'claude-sonnet-5-5:high', agy, 'agy', 2]
	] as const) {
		hub.queue(item, model);
		await hub.advance(5_000);
		// This fixture's local driver simulates an already-started interactive Gemini run.
		// The provider launcher fixture separately verifies the agy command and startup.
		if (command === 'agy') seedInteractiveGeminiRun(hub, item);
		await hub.request(`/items/${item}/start`);
		await recordFixtureAnswer(hub, item);
		const name = hub.panes().find((pane) => pane.startsWith(`auto-${item.slice(0, 6)}-`))!;
		expect(name).toBeDefined();
		hub.change(name, { y, command });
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
		if (command === 'agy') {
			hub.screen(name, agy.replaceAll('esc to interrupt', 'idle'));
			hub.change(name, { y });
		}
		await hub.advance(minute);
		if (command === 'agy') {
			await hub.advance(minute);
			expect(hub.panes()).not.toContain(name);
		}
	}
}

async function recordFixtureAnswer(hub: TrackerSlotFixture, item: string) {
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
}

function seedInteractiveGeminiRun({ runtime, database }: TrackerSlotFixture, itemId: string) {
	const { store } = runtime;
	const run = managedDispatchRuns(database, store.node).find((entry) => entry.item_id === itemId);
	expect(run).toBeDefined();
	if (!run) throw new Error('Synthetic run was not started');
	store.commitLocal(() => {
		persistDispatchRun(
			store,
			{ ...run, cli: 'gemini', model: 'gemini-4-hydrogen', revision: run.revision + 1 },
			store.node
		);
		return { result: undefined };
	});
}
