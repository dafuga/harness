import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HubHomeReminder from '../../src/components/projects-sessions/hub-home/HubHomeReminder.svelte';
import HubHomeBoard from '../../src/components/projects-sessions/hub-home/HubHomeBoard.svelte';
import HubHomeBoardStrip from '../../src/components/projects-sessions/hub-home/HubHomeBoardStrip.svelte';
import DeviceListRow from '../../src/components/accounts-access/DeviceListRow.svelte';

const at = '2026-12-01T12:00:00Z';
const now = Date.parse(at);

function boardView(machines: Array<Record<string, unknown>>) {
	return {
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
			linkedComputers: machines.length,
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
			machines
		},
		open: vi.fn(),
		showColumn: vi.fn()
	};
}

test('due reminder reuses ListRow with valid title trigger and separate Done and Snooze actions', () => {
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
	expect(body).toContain('data-field="dotColor"');
	expect(body).toContain('Book room');
	expect(body).toContain('Due now');
	expect(body).toContain('Work · Weekly');
	const buttons = body.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
	expect(buttons).toHaveLength(3);
	expect(body).toContain('class="t hh-reminder-title"');
	for (const button of buttons) expect(button).not.toMatch(/<div\b/);
	expect(body).toContain('aria-label="Done: Book room"');
	expect(body).toContain('aria-label="Snooze: Book room"');
	expect(body.match(/aria-haspopup="dialog"/g)).toHaveLength(2);
});

test('upcoming reminder omits the warn dot while preserving dialog and actions', () => {
	const future = new Date(now + 48 * 3_600_000).toISOString();
	const { body } = render(HubHomeReminder, {
		props: {
			reminder: {
				itemId: 'b',
				title: 'Water plant',
				at: future,
				repeats: null,
				project: 'Personal',
				updatedAt: at
			},
			now,
			send: vi.fn(),
			receipt: vi.fn()
		}
	});
	expect(body).toContain('data-harness-component="list-row"');
	expect(body).not.toContain('data-field="dotColor"');
	expect(body).toContain('aria-label="Done: Water plant"');
	expect(body).toContain('aria-label="Snooze: Water plant"');
});

test('computer strip reuses inline ListRow inside one valid dialog trigger button', () => {
	const { body } = render(HubHomeBoardStrip, {
		props: boardView([
			{ name: 'Lab', status: 'offline', agentCount: 9, resources: { cores: 4, loadOne: 3 } },
			{
				name: 'harbor-mbp-2',
				status: 'overloaded',
				agentCount: 2,
				resources: { cores: 10, loadOne: 3.5, ramTotalMB: 65536, ramAvailableMB: 12288 }
			}
		]) as never
	});
	const list = body.split('aria-label="Computers"')[1].split('</ul>')[0];
	expect(list.match(/data-harness-component="list-row"/g)).toHaveLength(2);
	expect(list).toContain('<span class="li stackp" data-harness-component="list-row">');
	const buttons = list.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
	expect(buttons).toHaveLength(2);
	for (const button of buttons) expect(button).not.toMatch(/<div\b/);
	expect(list).toContain('Lab');
	expect(list).toContain('Offline');
	expect(list).toContain('MacBook 2');
	expect(list).toContain('Overloaded');
	expect(list).toContain('0 sessions');
	expect(list).toContain('2 sessions');
	expect(list.match(/Not reported/g)).toHaveLength(2);
	expect(list.match(/aria-haspopup="dialog"/g)).toHaveLength(2);
});

test('DeviceListRow reuses ListRow and preserves caller-provided computer actions', () => {
	const { body } = render(DeviceListRow, {
		props: {
			name: 'Harbor Mac',
			status: 'Online',
			children: createRawSnippet(() => ({
				render: () => '<button type="button" aria-label="Connect to Harbor Mac">Connect</button>'
			}))
		}
	});
	expect(body).toMatch(/<li class="device-row(?:\s|")/);
	expect(body).toContain('data-harness-component="list-row"');
	expect(body).toContain('<strong data-field="title">Harbor Mac</strong>');
	expect(body).toContain('<span class="sub" data-field="quietLine">Online</span>');
	expect(body).toContain('aria-label="Connect to Harbor Mac"');
});

test('DeviceListRow renders Unavailable when name is missing', () => {
	const { body } = render(DeviceListRow, {
		props: {
			name: '',
			status: 'Offline',
			children: createRawSnippet(() => ({
				render: () => '<button type="button">Manage</button>'
			}))
		}
	});
	expect(body).toContain('data-harness-component="list-row"');
	expect(body).toContain('<strong data-field="title">Unavailable</strong>');
	expect(body).toContain('Offline');
});

test('HubHomeBoard omits the retired New task button', () => {
	const data = boardView([]);
	const { body } = render(HubHomeBoard, {
		props: {
			view: data.view,
			open: data.open,
			send: vi.fn(),
			receipt: vi.fn()
		}
	});
	expect(body).not.toContain('New task');
	expect(body).not.toContain('hb-new');
});
