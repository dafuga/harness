import { test, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { withTempRepo } from './support/temporary';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import {
	typedApiPromptText,
	typedCatalogue,
	typedBindingIssue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';

const root = process.cwd();
const page = 'src/pages/TypedTestPage.svelte';
const states = uiStates.map((name) => ({ name, when: 'x', shows: 'y' }));
function binding(over: Record<string, unknown>) {
	return {
		kind: 'field',
		label: 'Snapshot',
		selector: '#snapshot',
		component: page,
		prop: 'snapshot',
		factory: 'TypedTestFactory',
		step: 'load-snapshot',
		port: 'snapshot',
		apiRequest: 'GET /api/hub-home',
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

function requireCatalogue() {
	const typed = typedCatalogue(root);
	expect(typed && 'catalogue' in typed).toBe(true);
	if (!typed || !('catalogue' in typed)) throw new Error('catalogue unavailable');
	return typed.catalogue;
}
function expectEndpoint(
	catalogue: ReturnType<typeof requireCatalogue>,
	method: string,
	path: string
) {
	const endpoint = catalogue.endpoints.find((e) => e.method === method && e.path === path);
	expect(endpoint).toBeDefined();
	if (!endpoint) throw new Error(`endpoint unavailable: ${method} ${path}`);
	return endpoint;
}
test('typed catalogue is the real Hub projection, not hand-mapped endpoints', () => {
	const catalogue = requireCatalogue();
	const home = expectEndpoint(catalogue, 'GET', '/api/hub-home');
	expect(home.response.name).toBe('ReadHomeResult');
	expect(home.response.fields.map((f) => f.name)).toContain('snapshot');
	const chat = expectEndpoint(catalogue, 'POST', '/api/hub-home/chat');
	expect(chat.request?.name).toBe('HomeChatInput');
	expect(chat.request?.fields.map((f) => f.name)).toContain('text');
	expect(chat.response.name).toBe('HomeChatReceipt');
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

	const badField = planWith([binding({ port: 'value', prop: 'value', selector: '#snapshot' })]);
	expect(badField.bindings).toEqual([]);
	expect(badField.issues.join(' ')).toMatch(/no field compatible/);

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
			{ tag: 'span', selector: '#snapshot', field: 'snapshot', component: page },
			{ tag: 'span', selector: '#mystery', field: 'mysteryField', component: page }
		]
	});
	const bySelector = Object.fromEntries(proposed.bindings.map((b) => [b.selector, b]));
	expect(bySelector['#snapshot'].apiRequest).toBe('GET /api/hub-home');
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
