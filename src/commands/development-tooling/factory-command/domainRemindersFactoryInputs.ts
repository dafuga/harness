// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const remindersDomainFactoryInput: DomainFactoryInput = {
	domain: 'Reminders',
	factory: 'RemindersFactory',
	summary:
		'Merges live and stored reminders, groups Work/Personal, summarizes 14 days, completes and snoozes live rows only.',
	consumers: ['packages/reports/src/built/pages/HubRemindersPage.svelte'],
	supersedes: ['HubRemindersPageFactory', 'SyncFactory'],
	notes: ['Live rows key by itemId, stored rows by id; the namespaces never merge.'],
	steps: [
		{
			id: 'read-reminders',
			port: 'rows',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read live snapshot reminders with armed times and receipt state.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['liveReminders']
		},
		{
			id: 'read-stored-reminders',
			port: 'storedRows',
			apiRequest: 'GET /api/hub-personal',
			mock: 'fixture',
			label: 'Read permitted stored reminders from the personal snapshot.',
			server: 'packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts:servePersonal',
			client: 'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
			inputs: ['scope'],
			outputs: ['storedReminders']
		},
		{
			id: 'select-day',
			port: 'day',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Resolve the local today day; Today returns to the current calendar day.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['selectedDay', 'now'],
			outputs: ['day']
		},
		{
			id: 'select-scope',
			port: 'selectedScope',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Apply shell Work/Personal scope selection to the reminder rows.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['scope'],
			outputs: ['selectedScope']
		},
		{
			id: 'authorize-row',
			port: 'showActions',
			apiRequest: 'local only',
			mock: 'fixture',
			label:
				'Allow Done/Snooze only on live rows with unchanged armed time and no accepted action.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['source', 'armedAt', 'acceptedAction'],
			outputs: ['showActions']
		},
		{
			id: 'present-row',
			port: 'row',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Format title, due label, source label and highlighted due-now flag.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['reminder'],
			outputs: ['row']
		},
		{
			id: 'group-rows',
			port: 'work',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Group rows into Work and Personal groups for the selected scope.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/lib/projects-sessions/hub-home/reminderGroups.ts',
			inputs: ['rows', 'selectedScope'],
			outputs: ['work', 'personal']
		},
		{
			id: 'summarize',
			port: 'summary',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Summarize the next 14 days of reminders for the agenda header.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['rows'],
			outputs: ['summary']
		},
		{
			id: 'present-agenda',
			port: 'agenda',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Present grouped agenda with desktop and phone attention chips.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['work', 'personal', 'summary'],
			outputs: ['agenda']
		},
		{
			id: 'open-create',
			port: 'create',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Open the new-reminder flow for the selected day and scope.',
			server: 'client route /reminders',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['day', 'selectedScope'],
			outputs: ['draft']
		},
		{
			id: 'open-detail',
			port: 'detail',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Open one reminder detail from its row without side effects.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubRemindersPage.svelte',
			inputs: ['row'],
			outputs: ['detail']
		},
		{
			id: 'complete',
			port: 'receipt',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Complete a live reminder by kind reminder-done naming its listed time.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
			inputs: ['itemId', 'at'],
			outputs: ['receipt']
		},
		{
			id: 'snooze',
			port: 'receipt',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Snooze a live reminder by kind reminder-snooze naming its listed time.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
			inputs: ['itemId', 'at'],
			outputs: ['receipt']
		}
	]
};
