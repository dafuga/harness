import { test, expect, vi } from 'vitest';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	bindUi,
	bindingModule
} from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { executeReadReminders } from '../output/built-factories/RemindersFactory/steps/read-reminders/read-reminders';
import { executeSelectDay } from '../output/built-factories/RemindersFactory/steps/select-day/select-day';
import { executeSelectScope } from '../output/built-factories/RemindersFactory/steps/select-scope/select-scope';
import { executeAuthorizeRow } from '../output/built-factories/RemindersFactory/steps/authorize-row/authorize-row';
import { executePresentRow } from '../output/built-factories/RemindersFactory/steps/present-row/present-row';
import { executeGroupRows } from '../output/built-factories/RemindersFactory/steps/group-rows/group-rows';
import { executeSummarize } from '../output/built-factories/RemindersFactory/steps/summarize/summarize';
import { executePresentAgenda } from '../output/built-factories/RemindersFactory/steps/present-agenda/present-agenda';
import { executeOpenCreate } from '../output/built-factories/RemindersFactory/steps/open-create/open-create';
import { executeOpenDetail } from '../output/built-factories/RemindersFactory/steps/open-detail/open-detail';
import { executeComplete } from '../output/built-factories/RemindersFactory/steps/complete/complete';
import { executeSnooze } from '../output/built-factories/RemindersFactory/steps/snooze/snooze';

const page = 'packages/hub/src/built/pages/HubRemindersPage.svelte';
const tile = 'packages/hub/src/components/projects-sessions/ReminderAgendaTile.svelte';

const specs: Array<['action' | 'field', string, string, string, string, string]> = [
	['action', 'onToday', 'Today', page, 'HubRemindersPage.onToday', 'select-day'],
	['action', 'onScope', 'Scope', page, 'HubRemindersPage.onScope', 'select-scope'],
	[
		'action',
		'onNewReminder',
		'New reminder',
		page,
		'HubRemindersPage.onNewReminder',
		'open-create'
	],
	['action', 'onOpen', 'Open reminder', tile, 'ReminderAgendaTile.onOpen', 'open-detail'],
	['action', 'onDone', 'Done', tile, 'ReminderAgendaTile.onDone', 'complete'],
	['action', 'onSnooze', 'Snooze', tile, 'ReminderAgendaTile.onSnooze', 'snooze'],
	['field', 'day', 'Selected day', page, 'HubRemindersPage.day', 'select-day'],
	['field', 'pageTitle', 'Page title', page, 'HubRemindersPage.pageTitle', 'present-agenda'],
	['field', 'helperText', 'Helper text', page, 'HubRemindersPage.helperText', 'present-agenda'],
	[
		'field',
		'newReminderLabel',
		'New label',
		page,
		'HubRemindersPage.newReminderLabel',
		'present-agenda'
	],
	['field', 'doneLabel', 'Done label', page, 'HubRemindersPage.doneLabel', 'present-agenda'],
	['field', 'snoozeLabel', 'Snooze label', page, 'HubRemindersPage.snoozeLabel', 'present-agenda'],
	['field', 'desktopChips', 'Desktop chips', page, 'HubRemindersPage.desktopChips', 'summarize'],
	['field', 'phoneChips', 'Phone chips', page, 'HubRemindersPage.phoneChips', 'summarize'],
	['field', 'summary', 'Summary', page, 'HubRemindersPage.summary', 'summarize'],
	['field', 'work', 'Work group', page, 'HubRemindersPage.work', 'group-rows'],
	['field', 'personal', 'Personal group', page, 'HubRemindersPage.personal', 'group-rows'],
	['field', 'rowKey', 'Row key', tile, 'ReminderAgendaTile.rowKey', 'read-reminders'],
	['field', 'title', 'Title', tile, 'ReminderAgendaTile.title', 'present-row'],
	['field', 'dueLabel', 'Due label', tile, 'ReminderAgendaTile.dueLabel', 'present-row'],
	['field', 'sourceLabel', 'Source label', tile, 'ReminderAgendaTile.sourceLabel', 'present-row'],
	['field', 'openLabel', 'Open label', tile, 'ReminderAgendaTile.openLabel', 'present-row'],
	['field', 'highlighted', 'Highlighted', tile, 'ReminderAgendaTile.highlighted', 'present-row'],
	['field', 'showActions', 'Show actions', tile, 'ReminderAgendaTile.showActions', 'authorize-row']
];

const acceptedBindings = specs.map(([kind, prop, label, component, selector, step]) => ({
	kind,
	prop,
	label,
	component,
	selector,
	factory: 'RemindersFactory',
	step,
	port: prop
}));

const states = uiStates.map((name) =>
	name === 'pending approval'
		? { name, notApplicable: 'No approval workflow on Reminders.' }
		: { name, when: `Reminders ${name}`, shows: `Render ${name} state` }
);

test('legacy umbrella RemindersFactory bindings fail closed while ReadReminders resolves cleanly', () => {
	const inventory = acceptedBindings.map((b) =>
		b.kind === 'action'
			? { selector: b.selector, action: b.label }
			: { selector: b.selector, field: b.prop }
	);
	const legacy = planUi(process.cwd(), 'Reminders', inventory, {
		bindings: acceptedBindings,
		states
	});
	expect(legacy.issues.some((i) => /missing apiRequest/i.test(i))).toBe(true);

	const opBindings = [
		{
			kind: 'field' as const,
			prop: 'liveReminders',
			label: 'Reminders',
			component: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			selector: 'main .ny-grid',
			factory: 'ReadReminders',
			step: 'read-reminders',
			port: 'liveReminders',
			apiRequest: 'GET /api/reminders'
		}
	];
	const plan = planUi(
		process.cwd(),
		'Reminders',
		[{ selector: 'main .ny-grid', field: 'liveReminders' }],
		{ bindings: opBindings, states }
	);
	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	expect(bindingModule(plan)).toContain('ReadReminders');
});

test('RemindersFactory separates live/stored namespaces, groups rows and hides zero-due chips', async () => {
	const read = await executeReadReminders({
		liveReminders: [
			{ itemId: 'r1', title: 'Pay invoice', group: 'work', at: '2026-12-12T10:00:00.000Z' }
		],
		storedReminders: [
			{ id: 'r1', title: 'Dentist', group: 'personal', dueAt: '2026-12-15T10:00:00.000Z' }
		],
		authorized: true
	});
	expect(read.rowKey).toBe('live:r1');
	const now = Date.parse('2026-12-12T12:00:00.000Z');
	expect(await executeSelectDay({ onToday: true, now })).toEqual({ day: '2026-12-12' });
	expect(await executeSelectScope({ scope: 'all' })).toEqual({ selectedScope: 'all' });
	const row = await executePresentRow({
		title: 'Pay invoice',
		at: '2026-12-12T10:00:00.000Z',
		project: 'Finance',
		repeat: 'Monthly',
		now
	});
	expect(row).toMatchObject({
		highlighted: true,
		sourceLabel: 'Finance · Monthly',
		openLabel: 'Open Pay invoice'
	});
	const grouped = await executeGroupRows({
		rows: [{ ...row, group: 'work' }],
		selectedScope: 'all',
		day: '2026-12-12'
	});
	const sum = await executeSummarize({ work: grouped.work, personal: grouped.personal, now });
	expect(sum.desktopChips).toEqual([{ label: '1 due', icon: 'dot' }]);
	expect(await executePresentAgenda({ summary: sum.summary })).toMatchObject({
		pageTitle: 'Reminders',
		newReminderLabel: 'New reminder'
	});
});

test('RemindersFactory enforces live unchanged armedAt for complete/snooze and invokes handlers', async () => {
	expect(
		await executeAuthorizeRow({
			source: 'stored',
			armedAt: '2026-12-12T10:00:00Z',
			currentArmedAt: '2026-12-12T10:00:00Z',
			acceptedAction: false
		})
	).toEqual({ showActions: false });
	expect(
		await executeAuthorizeRow({
			source: 'live',
			armedAt: '2026-12-12T10:00:00Z',
			currentArmedAt: '2026-12-12T10:00:00Z',
			acceptedAction: false
		})
	).toEqual({ showActions: true });

	const cb = vi.fn();
	expect(await executeOpenCreate({ onNewReminder: cb })).toEqual({ opened: true });
	expect(await executeOpenDetail({ onOpen: cb, rowKey: 'live:r1' })).toEqual({
		selectedRowKey: 'live:r1',
		focusRetained: true
	});
	expect(
		await executeComplete({
			onDone: cb,
			rowKey: 'live:r1',
			armedAt: '2026-12-12T10:00:00Z',
			showActions: true
		})
	).toEqual({
		completed: true,
		occurrence: '2026-12-12T10:00:00Z'
	});
	await expect(
		executeSnooze({
			onSnooze: cb,
			rowKey: 'stored:r1',
			at: '2026-12-12T15:00:00Z',
			showActions: false
		})
	).rejects.toMatchObject({ code: 'ACTION_NOT_ALLOWED' });
});
