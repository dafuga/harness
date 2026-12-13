// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput, DomainFactoryStepInput } from './domainFactoryInputs.types';

export type { DomainFactoryInput, DomainFactoryStepInput } from './domainFactoryInputs.types';

type Mock = DomainFactoryStepInput['mock'];
const step = (
	id: string,
	port: string,
	apiRequest: string,
	mock: Mock,
	label: string,
	server: string,
	client: string,
	inputs: string[],
	outputs: string[]
): DomainFactoryStepInput => ({
	id,
	port,
	apiRequest,
	mock,
	label,
	server,
	client,
	inputs,
	outputs
});

const HOME = 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome';
const HOME_CLIENT = 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome';
const PROJECTS_API = 'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts';
const BUILT = 'packages/reports/src/built/pages';

/** One factory per Hub domain. Each step is a real client call or a local derivation. */
export const domainFactoryInputs: DomainFactoryInput[] = [
	{
		domain: 'Tasks',
		factory: 'TasksFactory',
		summary:
			'Lists tracker tasks and one task detail from the owner home snapshot, opens chat and control.',
		consumers: [`${BUILT}/HubTasksPage.svelte`, `${BUILT}/HubTaskDetailPage.svelte`],
		supersedes: ['HubTasksPageFactory', 'TaskDetailFactory'],
		notes: ['DOM-label steps such as checkTabletLayout are retired, not carried over.'],
		steps: [
			step(
				'read-tasks',
				'tasks',
				'GET /api/hub-home',
				'fixture',
				'List tracker tasks from the owner home snapshot; validate itemId and title.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['tasks']
			),
			step(
				'present-task',
				'task',
				'local only',
				'local-fake',
				'Format one task title, project, status and machine label for its tile.',
				'client derivation (no server call)',
				`${BUILT}/HubTasksPage.svelte`,
				['task'],
				['tile']
			),
			step(
				'open-task',
				'navigate',
				'local only',
				'local-fake',
				'Navigate only to the task validated /tasks/:id route.',
				'client route /tasks/:id',
				`${BUILT}/HubTasksPage.svelte`,
				['taskId'],
				['route']
			),
			step(
				'read-task-detail',
				'taskDetail',
				'local only',
				'fixture',
				'Read current work and latest note from the snapshot agent row for the task.',
				HOME,
				HOME_CLIENT,
				['snapshot', 'taskId'],
				['currentWork', 'latestNote']
			),
			step(
				'open-task-chat',
				'chat',
				'POST /api/hub-home/chat',
				'fixture',
				'Open task chat with a typed HomeChatInput message request.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
				['message'],
				['receipt']
			),
			step(
				'control-task',
				'controlled',
				'POST /api/hub-home/agents',
				'fixture',
				'Request the agent control change for the task agent id.',
				`${HOME.split(':')[0]}:browserAgents`,
				'packages/hub/src/components/projects-sessions/HubHome.svelte',
				['agentId'],
				['controlled']
			)
		]
	},
	{
		domain: 'Reminders',
		factory: 'RemindersFactory',
		summary:
			'Merges live and stored reminders, groups Work/Personal, summarizes 14 days, completes and snoozes live rows only.',
		consumers: [`${BUILT}/HubRemindersPage.svelte`],
		supersedes: ['HubRemindersPageFactory', 'SyncFactory'],
		notes: ['Live rows key by itemId, stored rows by id; the namespaces never merge.'],
		steps: [
			step(
				'read-reminders',
				'rows',
				'GET /api/hub-home',
				'fixture',
				'Read live snapshot reminders with armed times and receipt state.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['liveReminders']
			),
			step(
				'read-stored-reminders',
				'storedRows',
				'GET /api/hub-personal',
				'fixture',
				'Read permitted stored reminders from the personal snapshot.',
				'packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts:servePersonal',
				'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
				['scope'],
				['storedReminders']
			),
			step(
				'select-day',
				'day',
				'local only',
				'fixture',
				'Resolve the local today day; Today returns to the current calendar day.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['selectedDay', 'now'],
				['day']
			),
			step(
				'select-scope',
				'selectedScope',
				'local only',
				'fixture',
				'Apply shell Work/Personal scope selection to the reminder rows.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['scope'],
				['selectedScope']
			),
			step(
				'authorize-row',
				'showActions',
				'local only',
				'fixture',
				'Allow Done/Snooze only on live rows with unchanged armed time and no accepted action.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['source', 'armedAt', 'acceptedAction'],
				['showActions']
			),
			step(
				'present-row',
				'row',
				'local only',
				'fixture',
				'Format title, due label, source label and highlighted due-now flag.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['reminder'],
				['row']
			),
			step(
				'group-rows',
				'work',
				'local only',
				'fixture',
				'Group rows into Work and Personal groups for the selected scope.',
				'client derivation (no server call)',
				'packages/reports/src/lib/projects-sessions/hub-home/reminderGroups.ts',
				['rows', 'selectedScope'],
				['work', 'personal']
			),
			step(
				'summarize',
				'summary',
				'local only',
				'fixture',
				'Summarize the next 14 days of reminders for the agenda header.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['rows'],
				['summary']
			),
			step(
				'present-agenda',
				'agenda',
				'local only',
				'fixture',
				'Present grouped agenda with desktop and phone attention chips.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['work', 'personal', 'summary'],
				['agenda']
			),
			step(
				'open-create',
				'create',
				'local only',
				'local-fake',
				'Open the new-reminder flow for the selected day and scope.',
				'client route /reminders',
				`${BUILT}/HubRemindersPage.svelte`,
				['day', 'selectedScope'],
				['draft']
			),
			step(
				'open-detail',
				'detail',
				'local only',
				'local-fake',
				'Open one reminder detail from its row without side effects.',
				'client derivation (no server call)',
				`${BUILT}/HubRemindersPage.svelte`,
				['row'],
				['detail']
			),
			step(
				'complete',
				'receipt',
				'POST /api/hub-home/chat',
				'fixture',
				'Complete a live reminder by kind reminder-done naming its listed time.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
				['itemId', 'at'],
				['receipt']
			),
			step(
				'snooze',
				'receipt',
				'POST /api/hub-home/chat',
				'fixture',
				'Snooze a live reminder by kind reminder-snooze naming its listed time.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
				['itemId', 'at'],
				['receipt']
			)
		]
	},
	{
		domain: 'Agents',
		factory: 'AgentsFactory',
		summary:
			'Reads agent rows and messages from the home snapshot, opens agent chat and requests agent control.',
		consumers: [`${BUILT}/HubAgentsPage.svelte`],
		supersedes: ['AgentsFactory page steps'],
		notes: [
			'Project execution stays on POST /api/projects/:projectId/agent (HubAgentController); no browser caller invented.'
		],
		steps: [
			step(
				'read-agents',
				'agents',
				'GET /api/hub-home',
				'fixture',
				'Read agent rows with state, sessions, tasks and messages.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['agents']
			),
			step(
				'present-agent',
				'agent',
				'local only',
				'local-fake',
				'Format agent name, task, machine and model labels.',
				'client derivation (no server call)',
				`${BUILT}/HubAgentsPage.svelte`,
				['agent'],
				['present']
			),
			step(
				'present-agent-state',
				'state',
				'local only',
				'local-fake',
				'Map agent state needs-you, working, idle or offline for display.',
				'client derivation (no server call)',
				`${BUILT}/HubAgentsPage.svelte`,
				['agent'],
				['state']
			),
			step(
				'read-agent-messages',
				'messages',
				'local only',
				'fixture',
				'Read the agent snapshot messages in order for its detail.',
				HOME,
				HOME_CLIENT,
				['agent'],
				['messages']
			),
			step(
				'open-agent-chat',
				'chat',
				'POST /api/hub-home/chat',
				'fixture',
				'Message the live agent run with a typed HomeChatInput request.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
				['runId', 'text'],
				['receipt']
			),
			step(
				'control-agent',
				'controlled',
				'POST /api/hub-home/agents',
				'fixture',
				'Request the control change for the agent id.',
				`${HOME.split(':')[0]}:browserAgents`,
				'packages/hub/src/components/projects-sessions/HubHome.svelte',
				['agentId'],
				['controlled']
			)
		]
	},
	{
		domain: 'Projects',
		factory: 'ProjectsFactory',
		summary:
			'Lists, creates and reads hosted projects, members, invitations and comments through the projects API.',
		consumers: [
			`${BUILT}/HubProjectsPage.svelte`,
			`${BUILT}/HubProjectDetailPage.svelte`,
			'packages/hub/src/components/projects-sessions/ProjectCreate.svelte'
		],
		supersedes: ['HubProjectsPageFactory', 'ProjectDetailFactory'],
		notes: [
			'Project parts reads belong to Explorer; runs/plans/approve/changes mutations are denied 403 by the server.'
		],
		steps: [
			step(
				'list-projects',
				'projects',
				'GET /api/projects',
				'fixture',
				'List projects visible to the signed-in actor.',
				`${PROJECTS_API}:listProjects`,
				'packages/hub/src/routes/browserProjects.ts:list',
				['actor'],
				['projects']
			),
			step(
				'create-project',
				'project',
				'POST /api/projects',
				'fixture',
				'Create a project from a server-listed repository id.',
				`${PROJECTS_API}:collection`,
				'packages/hub/src/routes/browserProjects.ts:create',
				['name', 'repositoryId'],
				['project']
			),
			step(
				'read-project',
				'project',
				'GET /api/projects/:projectId',
				'fixture',
				'Read one project summary by validated id.',
				`${PROJECTS_API}:readProject`,
				'packages/hub/src/routes/browserProjects.ts:get',
				['projectId'],
				['project']
			),
			step(
				'list-members',
				'members',
				'GET /api/projects/:projectId/members',
				'fixture',
				'List members of the project.',
				`${PROJECTS_API}:readProject`,
				'packages/hub/src/routes/browserProjects.ts:members',
				['projectId'],
				['members']
			),
			step(
				'invite-member',
				'invitation',
				'POST /api/projects/:projectId/invitations',
				'fixture',
				'Create a viewer, commenter or writer invitation.',
				`${PROJECTS_API}:invitation`,
				'packages/hub/src/routes/browserProjects.ts:invite',
				['projectId', 'email', 'role'],
				['invitation']
			),
			step(
				'accept-invitation',
				'project',
				'POST /api/projects/:projectId/invitations/:invitationId/accept',
				'fixture',
				'Accept an invitation with its code.',
				`${PROJECTS_API}:invitation`,
				'packages/hub/src/routes/browserProjects.ts:accept',
				['projectId', 'invitationId', 'code'],
				['project']
			),
			step(
				'remove-member',
				'ok',
				'DELETE /api/projects/:projectId/members/:memberId',
				'fixture',
				'Remove one project member by id.',
				`${PROJECTS_API}:manageMembers`,
				'packages/hub/src/routes/browserApi.ts:send',
				['projectId', 'memberId'],
				['ok']
			),
			step(
				'present-project',
				'project',
				'local only',
				'local-fake',
				'Format project name, role and execution availability labels.',
				'client derivation (no server call)',
				`${BUILT}/HubProjectsPage.svelte`,
				['project'],
				['present']
			)
		]
	},
	{
		domain: 'Plans',
		factory: 'PlansFactory',
		summary:
			'Reads plan rows and steps from the home snapshot and counts plan progress for the plans page.',
		consumers: [`${BUILT}/HubPlansPage.svelte`],
		supersedes: ['PlansFactory load-count4', 'HubPlansPageFactory'],
		notes: [
			'Hosted plan mutation is denied 403; createPlan exists only via the project agent executor.'
		],
		steps: [
			step(
				'read-plans',
				'plans',
				'GET /api/hub-home',
				'fixture',
				'Read plan rows with state, stage, totals and steps.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['plans']
			),
			step(
				'present-plan',
				'plan',
				'local only',
				'local-fake',
				'Format plan title, project, state and updated labels.',
				'client derivation (no server call)',
				`${BUILT}/HubPlansPage.svelte`,
				['plan'],
				['present']
			),
			step(
				'count-plan-steps',
				'count',
				'local only',
				'local-fake',
				'Count done steps against the plan total.',
				'client derivation (no server call)',
				`${BUILT}/HubPlansPage.svelte`,
				['plan'],
				['count']
			),
			step(
				'read-plan-steps',
				'steps',
				'local only',
				'fixture',
				'Read the plan step rows with done flags in order.',
				HOME,
				HOME_CLIENT,
				['plan'],
				['steps']
			),
			step(
				'open-plan',
				'navigate',
				'local only',
				'local-fake',
				'Navigate only to the plan validated /plans/:id route.',
				'client route /plans/:id',
				`${BUILT}/HubPlansPage.svelte`,
				['planId'],
				['route']
			)
		]
	},
	{
		domain: 'Scheduled',
		factory: 'ScheduledFactory',
		summary:
			'Reads scheduled and overdue runs from the home snapshot, filters by source, and opens run chat.',
		consumers: [`${BUILT}/HubScheduledPage.svelte`],
		supersedes: ['HubScheduledPageFactory', 'SyncFactory'],
		notes: [
			'SyncFactory load-v1 was a settings-shaped duplicate; live sync stays on /api/sync/v1/live.'
		],
		steps: [
			step(
				'read-scheduled',
				'runs',
				'GET /api/hub-home',
				'fixture',
				'Read scheduled runs plus overdue runs with when-due state.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['runs']
			),
			step(
				'filter-schedule',
				'runs',
				'local only',
				'fixture',
				'Filter runs by All, Tracker or Claude source.',
				'client derivation (no server call)',
				`${BUILT}/HubScheduledPage.svelte`,
				['runs', 'filter'],
				['runs']
			),
			step(
				'present-run',
				'run',
				'local only',
				'local-fake',
				'Format run title, time, agent, machine and recurrence labels.',
				'client derivation (no server call)',
				`${BUILT}/HubScheduledPage.svelte`,
				['run'],
				['present']
			),
			step(
				'count-runs',
				'count',
				'local only',
				'local-fake',
				'Count runs in the selected filter for the page summary.',
				'client derivation (no server call)',
				`${BUILT}/HubScheduledPage.svelte`,
				['runs'],
				['count']
			),
			step(
				'open-run-chat',
				'chat',
				'POST /api/hub-home/chat',
				'fixture',
				'Open chat for a scheduled run with a typed HomeChatInput request.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
				['message'],
				['receipt']
			)
		]
	},
	{
		domain: 'NeedsYou',
		factory: 'NeedsYouFactory',
		summary:
			'Lists open structured asks, presents tappable options, submits answers and reads the answer receipt.',
		consumers: [`${BUILT}/HubNeedsYouAnswerPage.svelte`],
		supersedes: ['NeedsYouAnswerFactory'],
		notes: [
			'Confirm-kind asks (deploy, money, secret) need confirmation before any answer is sent.'
		],
		steps: [
			step(
				'read-open-asks',
				'asks',
				'GET /api/hub-home',
				'fixture',
				'List open asks from snapshot.openAsks, oldest first.',
				HOME,
				'packages/hub/src/built/runtime/needsLiveRuntime.ts',
				['snapshot'],
				['asks']
			),
			step(
				'read-overview-asks',
				'asks',
				'GET /api/tracker-overview',
				'fixture',
				'Read the tracker overview asks for the same open questions.',
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
				'packages/hub/src/routes/tracker-overview/overviewClient.ts',
				['overview'],
				['asks']
			),
			step(
				'present-ask',
				'ask',
				'local only',
				'local-fake',
				'Present ask title, question and two to four options; flag confirm kinds.',
				'client derivation (no server call)',
				`${BUILT}/HubNeedsYouAnswerPage.svelte`,
				['ask'],
				['present']
			),
			step(
				'submit-answer',
				'receipt',
				'POST /api/hub-home/chat',
				'fixture',
				'Submit the recommended tappable answer as a typed chat request.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/built/runtime/needsLiveSubmit.ts',
				['itemId', 'option'],
				['receipt']
			),
			step(
				'submit-other-answer',
				'receipt',
				'POST /api/hub-home/chat',
				'fixture',
				'Submit a free-text different answer as a typed chat request.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/built/runtime/needsLiveSubmit.ts',
				['itemId', 'text'],
				['receipt']
			),
			step(
				'read-answer-receipt',
				'receipt',
				'GET /api/hub-home/chat',
				'fixture',
				'Read the chat receipt by id after an answer or message.',
				`${HOME.split(':')[0]}:browserChat`,
				'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
				['id'],
				['receipt']
			)
		]
	},
	{
		domain: 'Vault',
		factory: 'VaultFactory',
		summary:
			'Reads strictly redacted vault request summaries from the tracker overview and opens native review; never exposes secrets.',
		consumers: [`${BUILT}/HubVaultPage.svelte`],
		supersedes: ['VaultFactory', 'VaultRequestsFactory'],
		notes: [
			'No route returns credential values; mail sign-in, calendar link and log export are typed local requests only.'
		],
		steps: [
			step(
				'read-requests',
				'task',
				'GET /api/tracker-overview',
				'fixture',
				'Read redacted request summaries: agent, task label, status, time, safe outcome.',
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
				'packages/hub/src/routes/tracker-overview/overviewClient.ts',
				['overview'],
				['requests']
			),
			step(
				'filter-requests',
				'requests',
				'local only',
				'fixture',
				'Split requests into pending and history without reading bodies.',
				'client derivation (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['requests', 'filter'],
				['requests']
			),
			step(
				'present-request',
				'request',
				'local only',
				'local-fake',
				'Present one redacted request label, status and time for review.',
				'client derivation (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['request'],
				['present']
			),
			step(
				'open-native-request',
				'launch',
				'local only',
				'local-fake',
				'Launch the native review for one request; never fetch secret values.',
				'client launcher (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['requestId'],
				['launch']
			),
			step(
				'sign-in-to-mail',
				'signInToMailRequest',
				'local only',
				'local-fake',
				'Produce the typed Mail sign-in request locally; hold no credentials.',
				'client derivation (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['request'],
				['signInToMailRequest']
			),
			step(
				'link-calendar',
				'linkCalendarRequest',
				'local only',
				'local-fake',
				'Produce the typed calendar-link request locally.',
				'client derivation (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['request'],
				['linkCalendarRequest']
			),
			step(
				'export-service-log',
				'exportServiceLogRequest',
				'local only',
				'local-fake',
				'Produce the typed service-log export request locally.',
				'client derivation (no server call)',
				`${BUILT}/HubVaultPage.svelte`,
				['request'],
				['exportServiceLogRequest']
			)
		]
	},
	{
		domain: 'Settings',
		factory: 'SettingsFactory',
		summary:
			'Owns account and session: auth status and sign-in, linked devices, and the Work/Personal scope setting.',
		consumers: [
			`${BUILT}/HubSettingsPage.svelte`,
			'packages/hub/src/routes/(accounts-access)/devices/+page.svelte'
		],
		supersedes: ['HubSettingsPageFactory', 'HubpersonalFactory'],
		notes: [
			'Account includes Session: status, challenge, Google, email proof, native handoff and logout.'
		],
		steps: [
			step(
				'read-session',
				'session',
				'GET /api/auth/status',
				'fixture',
				'Read the signed-in auth status for the account header.',
				'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:status',
				'packages/hub/src/utils/accounts-access/browserAuth.ts:status',
				[],
				['session']
			),
			step(
				'sign-in-google',
				'session',
				'POST /api/auth/google',
				'fixture',
				'Sign in with a Google credential and csrf token.',
				'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:google',
				'packages/hub/src/utils/accounts-access/browserAuth.ts:google',
				['credential', 'csrf'],
				['session']
			),
			step(
				'start-email-sign-in',
				'challenge',
				'POST /api/auth/email/start',
				'fixture',
				'Start email proof sign-in for an address.',
				'packages/hub/src/lib/verification-evidence/server/auth/EmailProofController.ts:start',
				'packages/hub/src/utils/accounts-access/browserAuth.ts:emailStart',
				['email'],
				['challenge']
			),
			step(
				'verify-email-sign-in',
				'session',
				'POST /api/auth/email/verify',
				'fixture',
				'Verify the emailed sign-in code.',
				'packages/hub/src/lib/verification-evidence/server/auth/EmailProofController.ts:verify',
				'packages/hub/src/utils/accounts-access/browserAuth.ts:emailVerify',
				['code'],
				['session']
			),
			step(
				'sign-out',
				'ok',
				'POST /api/auth/logout',
				'fixture',
				'End the current session.',
				'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:logout',
				'packages/hub/src/utils/accounts-access/browserAuth.ts:logout',
				[],
				['ok']
			),
			step(
				'read-devices',
				'devices',
				'GET /api/account/devices',
				'fixture',
				'List devices linked to the account.',
				'packages/hub/src/lib/verification-evidence/server/auth/NativeHandoffController.ts:devices',
				'packages/hub/src/routes/(accounts-access)/devices/+page.svelte',
				[],
				['devices']
			),
			step(
				'remove-device',
				'ok',
				'POST /api/account/devices',
				'fixture',
				'Remove one linked device by id.',
				'packages/hub/src/lib/verification-evidence/server/auth/NativeHandoffController.ts:removeDevice',
				'packages/hub/src/routes/(accounts-access)/devices/+page.svelte',
				['deviceId'],
				['ok']
			),
			step(
				'set-scope',
				'scope',
				'POST /api/hub-personal',
				'fixture',
				'Set the Work/Personal/Both scope on the personal snapshot.',
				'packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts:servePersonal',
				'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
				['scope'],
				['scope']
			),
			step(
				'read-provider-preference',
				'providerPreference',
				'GET /api/hub-home',
				'fixture',
				'Read the model provider preference carried by the home snapshot.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['providerPreference']
			),
			step(
				'present-setting',
				'setting',
				'local only',
				'local-fake',
				'Present one setting label and value with its availability reason.',
				'client derivation (no server call)',
				`${BUILT}/HubSettingsPage.svelte`,
				['setting'],
				['present']
			)
		]
	},
	{
		domain: 'Status',
		factory: 'StatusFactory',
		summary:
			'Reports computers and quota: linked hosts, live machine rows, subscription limits and fleet usage.',
		consumers: [
			'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
			`${BUILT}/HubSettingsPage.svelte`,
			'packages/hub/src/routes/tracker-overview/+page.svelte'
		],
		supersedes: ['HomeFactory', 'HubhomeFactory', 'SyncFactory'],
		notes: [
			'Quota reads are snapshot-carried; no separate quota route exists and none is invented.'
		],
		steps: [
			step(
				'read-computers',
				'computers',
				'GET /api/remote/hosts',
				'fixture',
				'List computers registered for the signed-in owner.',
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubRemoteController.ts:computers',
				'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
				['owner'],
				['computers']
			),
			step(
				'read-quota',
				'quota',
				'GET /api/hub-home',
				'fixture',
				'Read subscription limits, credits, history and fleet quota usage.',
				HOME,
				HOME_CLIENT,
				['snapshot'],
				['quota', 'quotaUsage']
			),
			step(
				'read-overview-status',
				'status',
				'GET /api/tracker-overview',
				'fixture',
				'Read tracker overview machine and project status rows.',
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
				'packages/hub/src/routes/tracker-overview/overviewClient.ts',
				['overview'],
				['status']
			),
			step(
				'present-computer',
				'computer',
				'local only',
				'local-fake',
				'Format computer name, online state, generation and client labels.',
				'client derivation (no server call)',
				'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
				['computer'],
				['present']
			),
			step(
				'present-quota',
				'quota',
				'local only',
				'local-fake',
				'Format provider, plan, limits left and reset times for display.',
				'client derivation (no server call)',
				`${BUILT}/HubSettingsPage.svelte`,
				['quota'],
				['present']
			)
		]
	},
	{
		domain: 'Explorer',
		factory: 'ExplorerFactory',
		summary:
			'Reads project parts, registry, entity, history and source at one pinned commit through the projects API.',
		consumers: [
			`${BUILT}/HubProjectDetailPage.svelte`,
			'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts'
		],
		supersedes: ['ProjectDetailFactory parts reads'],
		notes: [
			'Every read pins one 40-hex commit; refusals reject and nothing is synthesized client-side.'
		],
		steps: [
			step(
				'read-parts-overview',
				'overview',
				'GET /api/projects/:projectId/parts/overview',
				'fixture',
				'Read the parts overview counts at the pinned commit.',
				`${PROJECTS_API}:readParts`,
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsOverview',
				['projectId', 'commit'],
				['overview']
			),
			step(
				'read-parts-list',
				'parts',
				'GET /api/projects/:projectId/parts/:kind',
				'fixture',
				'List pages, components or factories at the pinned commit.',
				`${PROJECTS_API}:readParts`,
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsList',
				['projectId', 'kind', 'commit'],
				['parts']
			),
			step(
				'read-part-detail',
				'part',
				'GET /api/projects/:projectId/parts/:kind/:partId',
				'fixture',
				'Read one part detail matched against the derived index.',
				`${PROJECTS_API}:readParts`,
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsDetail',
				['projectId', 'kind', 'partId', 'commit'],
				['part']
			),
			step(
				'read-registry',
				'registry',
				'GET /api/projects/:projectId/registry',
				'fixture',
				'Read the unit registry projection at the pinned commit.',
				`${PROJECTS_API}:readProject`,
				'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
				['projectId', 'commit'],
				['registry']
			),
			step(
				'read-entity',
				'entity',
				'GET /api/projects/:projectId/entity',
				'fixture',
				'Read one entity contract from the projection.',
				`${PROJECTS_API}:readEntity`,
				'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
				['projectId', 'entityId', 'commit'],
				['entity']
			),
			step(
				'read-history',
				'history',
				'GET /api/projects/:projectId/history',
				'fixture',
				'Read paged entity history at the pinned commit.',
				`${PROJECTS_API}:readEntity`,
				'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
				['projectId', 'entityId', 'commit', 'page'],
				['history']
			),
			step(
				'read-source',
				'source',
				'GET /api/projects/:projectId/source',
				'fixture',
				'Read source text for one entity at the pinned commit.',
				`${PROJECTS_API}:readEntity`,
				'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
				['projectId', 'entityId', 'commit'],
				['source']
			),
			step(
				'present-part',
				'part',
				'local only',
				'local-fake',
				'Format one part summary name, kind and state labels.',
				'client derivation (no server call)',
				`${BUILT}/HubProjectDetailPage.svelte`,
				['part'],
				['present']
			)
		]
	}
];

export function domainFactoryInput(domain: string): DomainFactoryInput {
	const found = domainFactoryInputs.find(
		(entry) => entry.domain === domain || entry.factory === domain
	);
	if (!found) throw new Error(`unknown domain ${domain}`);
	return found;
}

/** The exact-step-ID brief the design factory draws from, in the proven goal format. */
export function domainFactoryGoal(input: DomainFactoryInput): string {
	const lines = input.steps.map((s) => `${s.id} port ${s.port} ${s.apiRequest} ${s.label}`);
	return [
		`Nonvisual runtime ${input.factory} for the signed-in Harness Hub. ${input.summary}`,
		'Implement only the following EXACT step IDs.',
		'One code step per ID. Use existing contracts and declared tools only, with no UI generation.',
		...lines,
		'Use typed inputs and outputs. Local only means derive the value from caller data, no I/O.',
		'Reject malformed requests without side effects. Never fabricate a response or expose secrets.',
		'Use the exact step IDs above unchanged, and no other steps.'
	].join('\n');
}
