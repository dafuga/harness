import { expect, test } from 'vitest';
import { planTrackerItemMutation as plan } from '../../../src/utils/projects-sessions/planTrackerItemMutation';
import { context, item, now } from './trackerItemFixture';

const fields = (input: Parameters<typeof plan>[0]) => plan(input, context).fields;

test('ignore records the previous status and unignore restores it with a pending flag', () => {
	expect(
		plan({ action: 'ignore', item, body: { reason: '  defer  ', until: 'today' } }, context).fields
	).toEqual({
		status: 'ignored',
		remind_at: null,
		ignored_reason: 'defer',
		ignored_by: 'unknown',
		ignored_at: now,
		ignored_until: '2026-07-02',
		ignored_prev_status: 'blocked',
		'note+': 'ignored by unknown: defer; until 2026-07-02'
	});
	const ignored = { ...item, status: 'ignored', ignored_prev_status: 'blocked', resolved: 0 };
	expect(
		plan({ action: 'unignore', item: ignored, body: { by: 'operator', note: 'resumed' } }, context)
			.fields
	).toEqual({
		status: 'blocked',
		ignored_until: null,
		needs_daniel: 1,
		'note+': 'unignored by operator: resumed; back to blocked'
	});
});

test('done refuses an unanswered Daniel decision unless forced, but never a ping or an answered flag', () => {
	const asked = {
		...item,
		status: 'in_progress',
		needs_daniel: 1,
		resolved: 0,
		question: 'Approve?'
	};
	expect(() => plan({ action: 'done', item: asked, body: { note: 'x' } }, context)).toThrow(
		/unanswered flag for Daniel/
	);
	expect(
		plan({ action: 'done', item: asked, body: { force: true } }, context).fields
	).toMatchObject({
		status: 'done'
	});
	const ping = {
		...asked,
		question:
			'host: Session auto-a-r1 is idle again after a watchdog check-in. Chief of Staff, please inspect the session.'
	};
	expect(fields({ action: 'done', item: ping, body: {} })).toMatchObject({ status: 'done' });
	expect(fields({ action: 'done', item: { ...asked, resolved: 1 }, body: {} })).toMatchObject({
		status: 'done'
	});
});
