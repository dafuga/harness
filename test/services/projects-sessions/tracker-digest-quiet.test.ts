import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { trackerDigestSession } from '../../../src/services/projects-sessions/tracker-node-service/trackerDigestSession';
import { withTempDir } from '../../support/temporary';
import {
	clock,
	fixtureItem,
	minute,
	notificationFixture,
	start,
	wire
} from './tracker-notification/fixture';
import { digestTmuxFixture } from './tracker-notification/digestTmuxFixture';

const destination = { kind: 'command' as const, id: 'claude' };

function attentionRequest(id: string, items: Record<string, unknown>[]) {
	return { id, destination, body: JSON.stringify({ event: 'attention', items }) };
}

function setupSession(root: string, now: () => number) {
	const tmux = join(root, 'tmux-fixture');
	const keys = join(root, 'keys.json');
	writeFileSync(tmux, `#!${process.execPath}\n${digestTmuxFixture}`, { mode: 0o700 });
	writeFileSync(join(root, 'mode'), 'idle');
	const send = trackerDigestSession(
		{ cli: 'claude', session: 'cos', tmux },
		'daniel-primary-mbp',
		now
	);
	const reset = () => {
		for (const file of ['keys.json', 'sent', 'typed']) rmSync(join(root, file), { force: true });
	};
	const literal = () => {
		const cmd: string = JSON.parse(readFileSync(keys, 'utf8')).at(-1);
		return / -l '([^']+)'/.exec(cmd)?.[1] ?? '';
	};
	return { send, keys, reset, literal };
}

test('session digest suppresses quiet events and wakes CoS only for asks, CoS blocks, and waited-on done', () =>
	withTempDir('hnt-digest-quiet-', async (root) => {
		const { send, keys, literal } = setupSession(root, () => Date.parse('2026-12-01T12:00:00Z'));
		const quiet = attentionRequest('quiet-batch', [
			{ event: 'blocked', item_id: 'blk111', title: 'Ordinary block', reason: 'waiting on CI' },
			{ event: 'done', item_id: 'don111', title: 'Unwaited done', result: 'long pasted note body' },
			{ event: 'launch_wait', item_id: 'lnch11', title: 'Queued run', reason: 'busy' }
		]);
		expect(await send(quiet)).toEqual({ status: 'sent' });
		expect(existsSync(keys)).toBe(false);

		const wake = attentionRequest('wake-batch', [
			{
				event: 'needs_daniel',
				item_id: 'ask111aaaa',
				title: 'Approve deploy',
				question: 'Ship today?',
				first_noticed_at: '2026-12-01T11:55:00Z'
			},
			{
				event: 'blocked',
				item_id: 'cos222bbbb',
				title: 'Needs routing',
				reason: 'waiting on Chief of Staff for host pick'
			},
			{
				event: 'done',
				item_id: 'don333cccc',
				title: 'Upstream PR',
				waited_on: true,
				result: 'SECRET_NOTE_BODY_SHOULD_NOT_BE_PASTED'
			}
		]);
		expect(await send(wake)).toEqual({ status: 'sent' });
		const message = literal();
		expect(message.length).toBeGreaterThan(0);
		expect(message.length).toBeLessThanOrEqual(600);
		expect(message).toContain('NEEDS DANIEL [ask111]: Approve deploy - Ship today?');
		expect(message).toContain('BLOCKED [cos222]: Needs routing - waiting on Chief of Staff');
		expect(message).toContain('DONE [don333]: Upstream PR (unblocks waiters)');
		expect(message).not.toContain('SECRET_NOTE_BODY_SHOULD_NOT_BE_PASTED');
	}));

test('session digest never repeats a NEEDS DANIEL reminder within 2 hours', () =>
	withTempDir('hnt-digest-cooldown-', async (root) => {
		let now = Date.parse('2026-12-01T12:00:00Z');
		const { send, keys, reset } = setupSession(root, () => now);
		const ask = [
			{
				event: 'needs_daniel',
				item_id: 'ask111aaaa',
				title: 'Approve deploy',
				question: 'Ship today?',
				first_noticed_at: '2026-12-01T11:55:00Z'
			}
		];
		expect(await send(attentionRequest('ask-1', ask))).toEqual({ status: 'sent' });
		expect(existsSync(keys)).toBe(true);

		reset();
		now += 60 * minute;
		expect(await send(attentionRequest('ask-2', ask))).toEqual({ status: 'sent' });
		expect(existsSync(keys)).toBe(false);

		now += 61 * minute;
		expect(await send(attentionRequest('ask-3', ask))).toEqual({ status: 'sent' });
		expect(existsSync(keys)).toBe(true);
	}));

test('attention batch marks a DONE item as waited_on only when an active blocked item references it', async () => {
	const f = notificationFixture();
	const noon = start - 8 * 60 * minute;
	f.at(noon);
	await f.service.tick();
	f.rows.set('abc123full', fixtureItem('abc123full', { status: 'done' }));
	f.rows.set('def456full', fixtureItem('def456full', { status: 'done' }));
	f.rows.set(
		'waiter111',
		fixtureItem('waiter111', { status: 'blocked', blocked_reason: 'waiting on abc123' })
	);
	f.ops.push(
		{
			seq: 1,
			item_id: 'abc123full',
			hlc: clock(noon),
			node: 'fixture-peer',
			actor: null,
			fields: { status: 'done' }
		},
		{
			seq: 2,
			item_id: 'def456full',
			hlc: clock(noon + 1000),
			node: 'fixture-peer',
			actor: null,
			fields: { status: 'done' }
		}
	);
	await f.service.tick();
	f.at(noon + 30 * minute);
	await f.restart().tick();
	const payload = wire(f.calls[0]);
	const items = payload.items as Array<{ item_id: string; waited_on?: boolean }>;
	expect(items.find((item) => item.item_id === 'abc123full')?.waited_on).toBe(true);
	expect(items.find((item) => item.item_id === 'def456full')?.waited_on).toBeUndefined();
});
