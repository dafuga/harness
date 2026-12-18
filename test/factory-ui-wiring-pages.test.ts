import { test, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { withTempRepo } from './support/temporary';
import {
	pageMappings,
	planUi,
	uiStates,
	wiring
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { wiringSheet } from '../src/commands/development-tooling/factory-command/uiWiringSheet';

const path = 'src/Cart.svelte';
const factory = 'CartFactory';
const step = 'open-cart';
const modulePath = 'output/built-factories/CartFactory/steps/open-cart/open-cart.ts';
const inventory = [
	{ tag: 'button', selector: '#open' },
	{ tag: 'span', selector: '#total', field: 'total' }
];
const bindings = [
	{
		kind: 'action',
		label: 'Open cart',
		selector: '#open',
		prop: 'openCart',
		component: path,
		factory,
		step,
		port: 'open'
	},
	{
		kind: 'field',
		label: 'Cart total',
		selector: '#total',
		prop: 'total',
		component: path,
		factory,
		step,
		port: 'balance'
	}
];
const states = uiStates.map((name) => ({
	name,
	when: 'Cart is ' + name,
	shows: 'Show ' + name
}));

function write(root: string, file: string, text: string) {
	const dest = join(root, file);
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, text);
}

function ready(root: string) {
	write(
		root,
		'designs/factories/CartFactory/factory.json',
		JSON.stringify({ name: factory, steps: [{ id: step, inputs: ['open'], outputs: ['balance'] }] })
	);
	write(
		root,
		modulePath,
		'export async function executeOpenCart(input){return {balance:input.open}}'
	);
	return planUi(root, 'Cart', inventory, { bindings, states });
}

test('pageMappings rolls bindings up per page, separates routes, and stays empty for components', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		const routeBinding = {
			kind: 'route' as const,
			label: 'Leave cart',
			selector: '#leave',
			prop: 'onLeave',
			component: 'src/pages/CartPage.svelte',
			factory: 'route',
			step: '/cart',
			port: 'navigate',
			route: '/cart',
			module: 'route',
			moduleSha256: null,
			definitionSha256: null
		};
		const pagePlan = wiring.parse({
			...plan,
			kind: 'page',
			bindings: [...plan.bindings, routeBinding]
		});
		const [page] = pageMappings(pagePlan);
		expect(page).toMatchObject({
			page: 'Cart',
			components: [path, routeBinding.component],
			factories: [factory],
			missingFactories: []
		});
		expect(page.actions).toEqual([`${path} openCart -> ${factory}.${step}`]);
		expect(page.fields).toEqual([`${path} total -> ${factory}.${step}`]);
		expect(page.routes).toEqual([`${routeBinding.component} onLeave -> route /cart`]);
		expect(pageMappings(wiring.parse({ ...pagePlan, kind: 'component' }))).toEqual([]);
		// Legacy plans saved before pages existed still render the page rollup.
		const legacy = { ...pagePlan };
		delete legacy.pages;
		expect(wiringSheet(legacy)).toContain('data-page-mapping');
		expect(wiringSheet(legacy)).toContain('CartPage.svelte');
	}));
