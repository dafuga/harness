import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HubHomeReminder from '../../src/components/projects-sessions/hub-home/HubHomeReminder.svelte';
import HubHomeBoardStrip from '../../src/components/projects-sessions/hub-home/HubHomeBoardStrip.svelte';

const at = '2026-12-01T12:00:00Z';
const now = Date.parse(at);

test('due row keeps the dialog trigger and separate Done and Snooze controls', () => {
	const { body } = render(HubHomeReminder, {
		props: {
			reminder: {
				itemId: 'a',
				title: 'Book room',
				at,
				repeats: 'Weekly',
				project: 'Work',
				updatedAt: at
			},
			now,
			send: vi.fn(),
			receipt: vi.fn()
		}
	});
	expect(body).toContain('data-harness-component="list-row"');
	expect(body).toContain('Book room');
	expect(body).toContain('Due now');
	expect(body).toContain('Work · Weekly');
	expect(body.match(/<button\b/g)).toHaveLength(3);
	expect(body).toContain('aria-label="Done: Book room"');
	expect(body).toContain('aria-label="Snooze: Book room"');
	expect(body.match(/aria-haspopup="dialog"/g)).toHaveLength(2);
});

test('offline computer uses one dialog trigger with no stale resource readings', () => {
	const { body } = render(HubHomeBoardStrip, {
		props: {
			view: {
				overview: null,
				agents: [],
				openAsks: [],
				reminders: [],
				controlled: [],
				plans: [],
				schedule: [],
				pastDue: [],
				quota: [],
				projects: [],
				projectsFailed: false,
				trackerProjects: null,
				projectSnapshots: {},
				work: [],
				owner: true,
				needsMac: false,
				linkedComputers: 1,
				connectMacHref: '/download',
				computers: null,
				trackerConnected: true,
				quotaConnected: true,
				now
			},
			live: {
				readAt: at,
				projects: [],
				hiddenRuns: 0,
				omittedRows: 0,
				machines: [
					{ name: 'Lab', status: 'offline', agentCount: 9, resources: { cores: 4, loadOne: 3 } }
				]
			},
			open: vi.fn(),
			showColumn: vi.fn()
		}
	});
	const row = body.split('<ul')[1].split('</ul>')[0];
	expect(row).toContain('data-harness-component="list-row"');
	expect(row).toContain('Lab');
	expect(row).toContain('Offline');
	expect(row).toContain('0 sessions');
	expect(row.match(/Not reported/g)).toHaveLength(2);
	expect(row.match(/<button\b/g)).toHaveLength(1);
	expect(row).toContain('aria-haspopup="dialog"');
});
