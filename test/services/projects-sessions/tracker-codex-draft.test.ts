import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { codexComposer, trackerSlotFixture } from '../../support/trackerSlotFixture';

test(
	'an answer stuck in a Codex composer gets a failed receipt and a watchdog alert',
	() => withTempDir('hnt-codex-draft-', verifyCodexDraft),
	90_000
);

async function verifyCodexDraft(root: string) {
	const hub = trackerSlotFixture(root, Date.parse('2026-11-25T12:00:00Z'));
	try {
		const item = 'draftcodex';
		hub.queue(item, 'gpt-6.2-sol:medium');
		await hub.advance(5_000);
		await hub.request(`/items/${item}/start`);
		await hub.request(`/items/${item}/flag`, { question: 'Choose the test region' });
		await hub.request(`/items/${item}/answer`, { answer: 'The test region' }, 'Chief of Staff');
		const name = hub.panes().find((pane) => pane.startsWith('auto-draftc-'))!;
		hub.screen(name, codexComposer('fixture ignores Enter'));
		await hub.advance(30_000);
		await hub.advance(30_000);
		const trace = hub.tmuxInput();
		expect(trace.match(/Tracker answer for item draftcodex/g)).toHaveLength(1);
		expect(trace.match(/send-keys -t %\d+ Enter/g)).toHaveLength(1);
		expect(hub.runtime.watchdog!.alerts()).not.toContainEqual(
			expect.objectContaining({ item_id: item, kind: 'answer-delivery' })
		);
		await hub.advance(90_000);
		await hub.advance(30_000);
		expect(hub.tmuxInput().match(/send-keys -t %\d+ Enter/g)).toHaveLength(2);
		const alerts = hub.runtime.watchdog!.alerts();
		expect(alerts).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ item_id: item, kind: 'answer-delivery' }),
				expect.objectContaining({ item_id: item, kind: 'idle-composer-draft' })
			])
		);
		expect(JSON.stringify(alerts)).not.toContain('Tracker answer for item');
		const notes = hub.database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all(item);
		expect(notes.map(({ text }) => text)).toContainEqual(
			expect.stringContaining(`not delivered to ${name}`)
		);
		hub.screen(name, codexComposer());
		await hub.advance(60_000);
		expect(hub.runtime.watchdog!.alerts()).not.toContainEqual(
			expect.objectContaining({ item_id: item, kind: 'idle-composer-draft' })
		);
		expect(hub.tmuxInput().match(/Tracker answer for item draftcodex/g)).toHaveLength(1);
	} finally {
		hub.database.close();
	}
}

test(
	'the watchdog submits a stale draft once only after an attached pane is detached',
	() => withTempDir('hnt-codex-recover-', verifyDetachedDraft),
	90_000
);

async function verifyDetachedDraft(root: string) {
	const hub = trackerSlotFixture(root, Date.parse('2026-11-25T12:00:00Z'));
	try {
		const item = 'staledraft';
		hub.queue(item, 'gpt-6.2-sol:medium');
		await hub.advance(5_000);
		await hub.request(`/items/${item}/start`);
		const name = hub.panes().find((pane) => pane.startsWith('auto-staled-'))!;
		hub.screen(name, codexComposer().replace('› ', '› [Pasted Content 1050 chars]'));
		hub.change(name, { attached: true, x: 3 });
		await hub.advance(60_000);
		expect(hub.tmuxInput()).not.toContain(' Enter');
		expect(hub.runtime.watchdog!.alerts()).toContainEqual(
			expect.objectContaining({ item_id: item, kind: 'idle-composer-draft' })
		);
		hub.change(name, { attached: false });
		await hub.advance(60_000);
		expect(hub.tmuxInput().match(/send-keys -t %\d+ Enter/g)).toHaveLength(1);
		expect(hub.runtime.watchdog!.alerts()).not.toContainEqual(
			expect.objectContaining({ item_id: item, kind: 'idle-composer-draft' })
		);
		await hub.advance(60_000);
		expect(hub.tmuxInput().match(/send-keys -t %\d+ Enter/g)).toHaveLength(1);
	} finally {
		hub.database.close();
	}
}
