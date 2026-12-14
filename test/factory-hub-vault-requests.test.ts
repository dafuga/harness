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
import { executeReadSummaries } from '../output/built-factories/VaultRequestsFactory/steps/read-summaries/read-summaries';
import { executeFilterRequests } from '../output/built-factories/VaultRequestsFactory/steps/filter-requests/filter-requests';
import { executeResolveLaunch } from '../output/built-factories/VaultRequestsFactory/steps/resolve-launch/resolve-launch';
import { executePresentGuidance } from '../output/built-factories/VaultRequestsFactory/steps/present-guidance/present-guidance';
import { executeOpenNative } from '../output/built-factories/VaultRequestsFactory/steps/open-native/open-native';
import { executeReturnHome } from '../output/built-factories/VaultRequestsFactory/steps/return-home/return-home';
import { executeShellHandoff } from '../output/built-factories/VaultRequestsFactory/steps/shell-handoff/shell-handoff';

const view = 'packages/hub/src/components/projects-sessions/VaultView.svelte';
const reqs = 'packages/hub/src/components/projects-sessions/VaultRequests.svelte';
const chief = 'packages/hub/src/components/projects-sessions/VaultChief.svelte';

const specs: Array<['action' | 'field', string, string, string, string, string]> = [
	['action', 'onBack', 'Back to Home', view, 'VaultView.onBack', 'return-home'],
	['action', 'onPending', 'Pending tab', view, 'VaultView.onPending', 'filter-requests'],
	['action', 'onHistory', 'History tab', view, 'VaultView.onHistory', 'filter-requests'],
	['action', 'onReview', 'Review on iPhone', view, 'VaultView.onReview', 'open-native'],
	['action', 'onChief', 'Chief spacer', chief, 'VaultChief.onChief', 'shell-handoff'],
	['field', 'selectedTab', 'Selected tab', view, 'VaultView.selectedTab', 'filter-requests'],
	['field', 'chiefLabel', 'Chief label', chief, 'VaultChief.chiefLabel', 'shell-handoff'],
	['field', 'phoneLabel', 'Phone label', chief, 'VaultChief.phoneLabel', 'shell-handoff'],
	['field', 'approvalGuidance', 'Guidance', view, 'VaultView.approvalGuidance', 'present-guidance'],
	['field', 'reviewLabel', 'Review label', view, 'VaultView.reviewLabel', 'present-guidance'],
	[
		'field',
		'vaultAvailable',
		'Vault available',
		view,
		'VaultView.vaultAvailable',
		'resolve-launch'
	],
	['field', 'requests', 'Request summaries', reqs, 'VaultRequests.requests', 'read-summaries'],
	['field', 'agent', 'Agent name', reqs, 'VaultRequests.agent', 'read-summaries'],
	['field', 'task', 'Redacted task', reqs, 'VaultRequests.task', 'read-summaries'],
	['field', 'status', 'Request status', reqs, 'VaultRequests.status', 'read-summaries'],
	['field', 'time', 'Request time', reqs, 'VaultRequests.time', 'read-summaries'],
	['field', 'outcome', 'Safe outcome', reqs, 'VaultRequests.outcome', 'read-summaries']
];

const acceptedBindings = specs.map(([kind, prop, label, component, selector, step]) => ({
	kind,
	prop,
	label,
	component,
	selector,
	factory: 'VaultRequestsFactory',
	step,
	port: prop
}));

const states = uiStates.map((name) => ({
	name,
	when: `Vault ${name}`,
	shows: `Render ${name} state`
}));

test('legacy umbrella VaultRequestsFactory bindings fail closed while ReadRequests resolves cleanly', () => {
	const inventory = acceptedBindings.map((b) =>
		b.kind === 'action'
			? { selector: b.selector, action: b.label }
			: { selector: b.selector, field: b.prop }
	);
	const legacy = planUi(process.cwd(), 'Vault', inventory, { bindings: acceptedBindings, states });
	expect(legacy.issues.some((i) => /missing apiRequest/i.test(i))).toBe(true);

	const vaultPage = 'packages/reports/src/built/pages/HubVaultPage.svelte';
	const opBindings = [
		{
			kind: 'field' as const,
			prop: 'requests',
			label: 'Vault requests',
			component: vaultPage,
			selector: 'main .ny-grid',
			factory: 'ReadRequests',
			step: 'read-requests',
			port: 'requests',
			apiRequest: 'GET /api/vault/requests'
		},
		{
			kind: 'action' as const,
			prop: 'pending',
			label: 'Pending',
			component: vaultPage,
			selector: 'button#pg-pending',
			factory: 'ui-local',
			step: 'filter-requests',
			port: 'pending',
			apiRequest: 'local only'
		},
		{
			kind: 'action' as const,
			prop: 'history',
			label: 'History',
			component: vaultPage,
			selector: 'button#pg-history',
			factory: 'ui-local',
			step: 'filter-requests',
			port: 'history',
			apiRequest: 'local only'
		}
	];
	const plan = planUi(
		process.cwd(),
		'Vault',
		[
			{ selector: 'main .ny-grid', field: 'requests' },
			{ selector: 'button#pg-pending', action: 'Pending' },
			{ selector: 'button#pg-history', action: 'History' }
		],
		{ bindings: opBindings, states }
	);
	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	const dispatch = vi.fn();
	const props = bindUi(plan, 'packages/reports/src/built/pages/HubVaultPage.svelte', {
		dispatch,
		read: (b) => b.port
	});
	expect(props.requests).toBe('requests');
	expect(bindingModule(plan)).toContain('ReadRequests');
});

test('VaultRequestsFactory redacts secrets, drops credentials/bodies, and enforces authorization', async () => {
	await expect(executeReadSummaries({ rawRequests: [], authorized: false })).rejects.toMatchObject({
		code: 'UNAUTHORIZED'
	});
	const res = await executeReadSummaries({
		authorized: true,
		timeZone: 'UTC',
		rawRequests: [
			{
				agent: 'Astra',
				task: 'Checkout Bearer supersecret123 card 4111222233334444 token=ghp_1234567890abcdef',
				status: 'pending',
				time: '2026-12-12T20:00:00.000Z',
				outcome: 'free-form leak',
				secret: 'TOP_SECRET',
				cvv: '999',
				body: '{"password":"abc"}'
			},
			{
				agent: 'Neon',
				task: 'Unlock domain key sk-live1234567890',
				status: 'approved',
				time: '2026-12-12T21:00:00.000Z',
				outcome: 'Approved on iPhone'
			}
		]
	});
	const serialized = JSON.stringify(res);
	for (const leak of [
		'supersecret123',
		'4111222233334444',
		'ghp_1234567890abcdef',
		'TOP_SECRET',
		'999',
		'password',
		'free-form leak',
		'sk-live1234567890'
	]) {
		expect(serialized).not.toContain(leak);
	}
	expect(res.requests).toHaveLength(2);
	expect(Object.keys((res.requests as Record<string, unknown>[])[0]).sort()).toEqual([
		'agent',
		'outcome',
		'status',
		'task',
		'time'
	]);
	expect(res.status).toBe('Pending on iPhone');
	expect(res.outcome).toBe('');
});

test('VaultRequestsFactory filters tabs, guards native launcher, and keeps shell handoff inert', async () => {
	const rows = [
		{ agent: 'Astra', task: 'Card fill', status: 'Pending on iPhone', time: '12/12', outcome: '' },
		{
			agent: 'Neon',
			task: 'Deploy key',
			status: 'Approved',
			time: '12/12',
			outcome: 'Approved on iPhone'
		}
	];
	expect(await executeFilterRequests({ requests: rows, onHistory: true })).toMatchObject({
		selectedTab: 'History',
		filteredRequests: [rows[1]]
	});
	expect(await executeResolveLaunch({ nativeHandlerAvailable: true, authorized: false })).toEqual({
		vaultAvailable: false
	});
	expect(await executePresentGuidance({ vaultAvailable: true })).toEqual({
		approvalGuidance: 'Vault decisions are made on iPhone.',
		reviewLabel: 'Review on iPhone'
	});
	const reviewSpy = vi.fn();
	await expect(
		executeOpenNative({ onReview: reviewSpy, vaultAvailable: false })
	).rejects.toMatchObject({
		code: 'NATIVE_VAULT_UNAVAILABLE'
	});
	expect(await executeOpenNative({ onReview: reviewSpy, vaultAvailable: true })).toEqual({
		launched: true
	});
	expect(reviewSpy).toHaveBeenCalledOnce();
	const chiefSpy = vi.fn();
	expect(await executeShellHandoff({ onChief: chiefSpy })).toEqual({
		chiefLabel: 'Chief of Staff',
		phoneLabel: 'iPhone Vault'
	});
	expect(chiefSpy).not.toHaveBeenCalled();
	expect(await executeReturnHome({ onBack: true, previousContext: 'Tasks' })).toEqual({
		closed: true,
		restoredContext: 'Tasks'
	});
});
