import { test, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { withTempRepo } from './support/temporary';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import {
	typedApiPromptText,
	typedCatalogue,
	typedBindingIssue,
	typedPropIssue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';

const root = process.cwd();
const page = 'src/pages/TypedTestPage.svelte';
const states = uiStates.map((name) => ({ name, when: 'x', shows: 'y' }));
function binding(over: Record<string, unknown>) {
	return {
		kind: 'field',
		label: 'Project list',
		selector: '#projects',
		component: page,
		prop: 'projects',
		factory: 'TypedTestFactory',
		step: 'load-projects',
		port: 'projects',
		apiRequest: 'GET /api/projects',
		...over
	};
}
function planWith(rows: Array<Record<string, unknown>>) {
	return planUi(
		root,
		'TypedTest',
		rows.map((r) => ({ kind: r.kind, selector: r.selector, label: r.label })),
		{ bindings: rows, states }
	);
}

test('typed catalogue is the real Hub projection, not hand-mapped endpoints', () => {
	const typed = typedCatalogue(root);
	expect(typed && 'catalogue' in typed).toBe(true);
	if (!typed || !('catalogue' in typed)) return;
	const home = typed.catalogue.endpoints.find(
		(e) => e.method === 'GET' && e.path === '/api/hub-home'
	);
	expect(home?.response.name).toBe('ReadHomeResult');
	expect(home?.response.fields.map((f) => f.name)).toContain('snapshot');
	const chat = typed.catalogue.endpoints.find(
		(e) => e.method === 'POST' && e.path === '/api/hub-home/chat'
	);
	expect(chat?.request?.name).toBe('HomeChatInput');
	expect(chat?.request?.fields.map((f) => f.name)).toContain('text');
	expect(chat?.response.name).toBe('HomeChatReceipt');
	const prompt = typedApiPromptText(root);
	expect(prompt).toContain('/api/hub-home/chat');
	expect(prompt).toContain('HomeChatInput');
	expect(prompt).toContain('ReadHomeResult');
}, 180000);

test('plan keeps only fields/actions bound to real compatible endpoint types', () => {
	const okField = binding({});
	const plan = planWith([okField]);
	expect(plan.issues).toEqual([]);
	expect(plan.bindings).toHaveLength(1);

	const badField = planWith([binding({ port: 'value', prop: 'value', selector: '#projects' })]);
	expect(badField.bindings).toEqual([]);
	expect(badField.issues.join(' ')).toMatch(/no field compatible/);

	const forbiddenSnapshot = planWith([
		binding({ port: 'snapshot', prop: 'snapshot', apiRequest: 'GET /api/hub-home' })
	]);
	expect(forbiddenSnapshot.bindings).toEqual([]);
	expect(forbiddenSnapshot.issues.join(' ')).toMatch(/hub-home snapshot and is forbidden/);

	const unknown = planWith([binding({ apiRequest: 'GET /api/not-real-endpoint' })]);
	expect(unknown.bindings).toEqual([]);
	expect(unknown.issues.join(' ')).toMatch(/not in the Hub API catalogue/);

	const missing: Record<string, unknown> = binding({});
	delete missing.apiRequest;
	const noApi = planWith([missing]);
	expect(noApi.bindings).toEqual([]);
	expect(noApi.issues.join(' ')).toMatch(/missing apiRequest/);

	const okAction = binding({
		kind: 'action',
		label: 'Send chat',
		selector: '#send',
		prop: 'text',
		step: 'send-chat',
		port: 'text',
		apiRequest: 'POST /api/hub-home/chat'
	});
	expect(planWith([okAction]).issues).toEqual([]);

	const badAction = binding({
		kind: 'action',
		label: 'Send chat',
		selector: '#send',
		prop: 'snapshot',
		step: 'send-chat',
		port: 'snapshot',
		apiRequest: 'POST /api/hub-home/chat'
	});
	const badActionPlan = planWith([badAction]);
	expect(badActionPlan.bindings).toEqual([]);
	expect(badActionPlan.issues.join(' ')).toMatch(/request .* has no field compatible/);
}, 180000);

test('typedBindingIssue rejects an invented path even when a response field name matches', () => {
	const typed = typedCatalogue(root);
	if (!typed || !('catalogue' in typed)) throw new Error('catalogue unavailable');
	expect(
		typedBindingIssue(typed.catalogue, binding({ apiRequest: 'GET /api/hub-home/evil' }) as never)
	).toMatch(/not in the Hub API catalogue/);
	expect(typedBindingIssue(typed.catalogue, binding({}) as never)).toBeNull();
}, 180000);

test('propose binds a Hub field to its proved endpoint and never invents one', () => {
	const proposed = proposeUiWiring(root, {
		kind: 'page',
		'validated target name': 'TypedTest',
		domElements: [
			{ tag: 'span', selector: '#reminders', field: 'liveReminders', component: page },
			{ tag: 'span', selector: '#mystery', field: 'mysteryField', component: page }
		]
	});
	const bySelector = Object.fromEntries(proposed.bindings.map((b) => [b.selector, b]));
	expect(bySelector['#reminders'].apiRequest).toBe('GET /api/reminders');
	expect(bySelector['#mystery'].apiRequest).toBe('local only');
}, 180000);

test('without a Hub catalogue the existing factory flow is unchanged', () =>
	withTempRepo(({ root: tmp }) => {
		expect(typedCatalogue(tmp)).toBeNull();
		const write = (file: string, text: string) => {
			mkdirSync(dirname(join(tmp, file)), { recursive: true });
			writeFileSync(join(tmp, file), text);
		};
		write(
			'designs/factories/CartFactory/factory.json',
			JSON.stringify({
				name: 'CartFactory',
				steps: [{ id: 'open-cart', inputs: ['open'], outputs: ['balance'] }]
			})
		);
		write(
			'output/built-factories/CartFactory/steps/open-cart/open-cart.ts',
			'export async function executeOpenCart(input){return {balance:input.open}}'
		);
		const plan = planUi(tmp, 'Cart', [{ kind: 'field', selector: '#total', label: 'Cart total' }], {
			bindings: [
				{
					kind: 'field',
					label: 'Cart total',
					selector: '#total',
					component: 'src/Cart.svelte',
					prop: 'total',
					factory: 'CartFactory',
					step: 'open-cart',
					port: 'balance'
				}
			],
			states
		});
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(1);
	}));

test('static routes need no declared prop while dynamic routes and undeclared actions still fail', () => {
	const typed = typedCatalogue(root);
	if (!typed || !('catalogue' in typed)) throw new Error('catalogue unavailable');
	const shell = 'packages/reports/src/built/components/HubPagesShell.svelte';
	expect(
		typedPropIssue(root, typed.catalogue, {
			kind: 'route',
			component: shell,
			prop: 'tasks',
			port: 'navigate',
			factory: 'route',
			step: '/tasks',
			route: '/tasks',
			apiRequest: 'local only'
		})
	).toBeNull();
	expect(
		typedPropIssue(root, typed.catalogue, {
			kind: 'route',
			component: shell,
			prop: 'missingTaskId',
			port: 'navigate',
			factory: 'route',
			step: '/tasks/:id',
			route: '/tasks/:id',
			apiRequest: 'local only'
		})
	).toMatch(/not declared by existing component/);
	expect(
		typedPropIssue(root, typed.catalogue, {
			kind: 'action',
			component: shell,
			prop: 'morePhoneRequest',
			port: 'morePhoneRequest',
			apiRequest: 'local only'
		})
	).toMatch(/not declared by existing component/);
	expect(
		typedPropIssue(root, typed.catalogue, {
			kind: 'field',
			component: shell,
			prop: 'activeScopeWorkPersonal',
			port: 'agents',
			apiRequest: 'GET /api/hub-personal'
		})
	).toMatch(/incompatible with endpoint response field/);
}, 180000);

test('HubPagesShell proposal and plan bind existing props, typed fields, scope and local handlers with zero issues', () => {
	const shellDom = [
		{ tag: 'a', selector: 'a#brand-logo.brand', label: 'Harness logo (Home)', href: '/home' },
		{ tag: 'button', selector: 'button#scope-work.scope-btn', label: 'Work scope' },
		{ tag: 'button', selector: 'button#scope-personal.scope-btn', label: 'Personal scope' },
		{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' },
		{ tag: 'button', selector: 'button#nav-home.nav-item.is-active', label: 'Home', href: '/home' },
		{ tag: 'button', selector: 'button#nav-tasks.nav-item', label: 'Tasks', href: '/tasks' },
		{ tag: 'button', selector: 'button#nav-reminders.nav-item', label: 'Reminders', href: '/reminders' },
		{ tag: 'button', selector: 'button#nav-agents.nav-item', label: 'Agents', href: '/agents' },
		{ tag: 'button', selector: 'button#nav-projects.nav-item', label: 'Projects', href: '/projects' },
		{ tag: 'button', selector: 'button#nav-scheduled.nav-item', label: 'Scheduled', href: '/scheduled' },
		{ tag: 'button', selector: 'button#nav-plans.nav-item', label: 'Plans', href: '/plans' },
		{ tag: 'button', selector: 'button#nav-settings.nav-item', label: 'Settings', href: '/settings' },
		{ tag: 'button', selector: 'button#nav-vault.nav-item', label: 'Vault', href: '/vault' },
		{ tag: 'button', selector: 'button#chief-btn.chief-btn', label: 'Chief of Staff' },
		{ tag: 'button', selector: 'button#nav-more.nav-item', label: 'More (phone)' },
		{ tag: 'span', selector: '#account-btn .avatar', field: 'Account identity (name & avatar)' },
		{ tag: 'div', selector: 'div.scope', field: 'Active scope (Work / Personal)' }
	];
	const proposed = proposeUiWiring(root, {
		kind: 'component',
		'target name': 'HubPagesShell',
		domElements: shellDom
	});
	const plan = planUi(root, 'HubPagesShell', shellDom, proposed);
	expect(plan.issues).toEqual([]);
	expect(plan.bindings).toHaveLength(20);
	const bySelector = Object.fromEntries(plan.bindings.map((b) => [b.selector, b]));
	expect(bySelector['[data-sample-banner="true"]']).toMatchObject({ prop: 'sampleMode', factory: 'ui-local' });
	expect(bySelector['[data-shell-notice="true"]']).toMatchObject({ prop: 'sampleNotice', factory: 'ui-local' });
	expect(bySelector['button[data-action="onDismissNotice"]']).toMatchObject({ prop: 'onDismissNotice', factory: 'ui-local' });
	const shell = 'packages/reports/src/built/components/HubPagesShell.svelte';
	expect(bySelector['#account-btn .avatar']).toMatchObject({
		component: shell,
		prop: 'accountIdentityNameAvatar',
		factory:'ReadSession',port:'request',apiRequest:'GET /api/auth/status'
	});
	expect(bySelector['div.scope']).toMatchObject({
		component: shell,
		prop: 'activeScopeWorkPersonal',
		factory:'ui-local',apiRequest:'local only'
	});
	expect(bySelector['button#scope-work.scope-btn']).toMatchObject({
		component: shell,
		prop: 'workScope',
		port: 'scope',
		apiRequest: 'POST /api/hub-personal'
	});
	expect(bySelector['button#scope-personal.scope-btn']).toMatchObject({
		component: shell,
		prop: 'personalScope',
		port: 'scope',
		apiRequest: 'POST /api/hub-personal'
	});
	expect(bySelector['button#account-btn.acct-btn']).toMatchObject({
		component: shell,
		prop: 'account',
		apiRequest: 'local only'
	});
	expect(bySelector['button#chief-btn.chief-btn']).toMatchObject({
		component: shell,
		prop: 'chiefOfStaff',
		apiRequest: 'local only'
	});
	expect(bySelector['button#nav-more.nav-item']).toMatchObject({
		component: shell,
		prop: 'morePhone',
		apiRequest: 'local only'
	});
}, 180000);

test('proves ListProjects and ReadProject bindings with exact verified outputs and fails closed', () => {
	const typed = typedCatalogue(root);
	if (!typed || !('catalogue' in typed)) throw new Error('catalogue unavailable');
	const listEp = typed.catalogue.endpoints.find(
		(e) => e.method === 'GET' && e.path === '/api/projects'
	);
	const detailEp = typed.catalogue.endpoints.find(
		(e) => e.method === 'GET' && e.path === '/api/projects/:projectId'
	);
	expect(listEp?.response.name).toBe('ProjectSummary[]');
	expect(listEp?.response.kind).toBe('array');
	expect(detailEp?.response.name).toBe('ProjectSummary');
	expect(detailEp?.response.kind).toBe('interface');

	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'projects',
			port: 'projects',
			apiRequest: 'GET /api/projects'
		})
	).toBeNull();
	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'apps',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId'
		})
	).toBeNull();

	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'projects',
			port: 'project',
			apiRequest: 'GET /api/projects'
		})
	).toMatch(/no field compatible/);
	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'project',
			port: 'projects',
			apiRequest: 'GET /api/projects/:projectId'
		})
	).toMatch(/no field compatible/);
	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'projects',
			port: 'bogus',
			apiRequest: 'GET /api/projects'
		})
	).toMatch(/no field compatible/);
	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'apps',
			port: 'bogus',
			apiRequest: 'GET /api/projects/:projectId'
		})
	).toMatch(/no field compatible/);
	expect(
		typedBindingIssue(typed.catalogue, {
			kind: 'field',
			component: page,
			prop: 'apps',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId/fake'
		})
	).toMatch(/not in the Hub API catalogue/);

	const wrongShapeCatalogue = {
		version: 1 as const,
		root,
		unresolved: [] as [],
		endpoints: [
			{
				path: '/api/projects',
				method: 'GET' as const,
				sourceFiles: ['fake.ts'],
				request: null,
				query: null,
				response: {
					name: 'OtherResponse',
					qualifiedName: 'OtherResponse',
					declarationFile: 'fake.ts',
					kind: 'interface' as const,
					text: 'OtherResponse',
					fields: [{ name: 'ok', optional: false, typeText: 'boolean' }]
				}
			},
			{
				path: '/api/projects/:projectId',
				method: 'GET' as const,
				sourceFiles: ['fake.ts'],
				request: null,
				query: null,
				response: {
					name: 'ProjectSummary[]',
					qualifiedName: 'ProjectSummary[]',
					declarationFile: 'fake.ts',
					kind: 'array' as const,
					text: 'ProjectSummary[]',
					fields: []
				}
			}
		]
	};
	expect(
		typedBindingIssue(wrongShapeCatalogue, {
			kind: 'field',
			component: page,
			prop: 'projects',
			port: 'projects',
			apiRequest: 'GET /api/projects'
		})
	).toMatch(/no field compatible/);
	expect(
		typedBindingIssue(wrongShapeCatalogue, {
			kind: 'field',
			component: page,
			prop: 'apps',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId'
		})
	).toMatch(/no field compatible/);

	const prompt = typedApiPromptText(root);
	expect(prompt).toContain('/api/projects');
	expect(prompt).toContain('/api/projects/:projectId');
	expect(prompt).toContain('ProjectSummary[]');
}, 180000);
