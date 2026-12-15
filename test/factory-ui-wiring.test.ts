import { digest } from '../src/commands/development-tooling/factory-command/uiWiringRegistry';
import { test, expect, vi } from 'vitest';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { withTempRepo } from './support/temporary';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	planDocument,
	wiringSheet
} from '../src/commands/development-tooling/factory-command/uiWiringSheet';
import {
	bindUi,
	bindingModule
} from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';

const path = 'src/Cart.svelte';
const step = 'open-cart';
const factory = 'CartFactory';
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
	shows: 'Show ' + name + ' <cart>'
}));
const source =
	'<script lang="ts">let {openCart,total}=$props();</script><button data-action="openCart" onclick={openCart}>Open</button><span data-field="total">{total}</span>';
const wave = (content: string) => JSON.stringify({ files: [{ path, content }] });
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
test('plan sheet, generated bindings and verification use real steps and published ports', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		expect(plan.issues).toEqual([]);
		expect(plan.bindings[0].module).toBe(modulePath);
		const sheet = wiringSheet(plan);
		for (const word of [factory, step, 'balance', 'Open cart', ...uiStates])
			expect(sheet).toContain(word);
		expect(sheet).not.toContain('<cart>');
		expect(verifyUi(plan, wave(source))).toEqual([]);
		expect(verifyUi(plan, 'bad')).toContain(
			'Invalid UI file bundle. Expected JSON with Svelte files.'
		);
		const dispatch = vi.fn();
		const read = vi.fn(() => 42);
		const props = bindUi(plan, path, { dispatch, read });
		expect(props.total).toBe(42);
		(props.openCart as (arg: number) => unknown)(2);
		expect(dispatch).toHaveBeenCalledWith(
			expect.objectContaining({ factory, step, port: 'open' }),
			2
		);
		expect(read).toHaveBeenCalledWith(expect.objectContaining({ factory, step, port: 'balance' }));
	}));
test('unmapped DOM actions, missing states, mismatched ports and stale module evidence block verification', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const plan = planUi(repo.root, 'Cart', inventory, {
			bindings: [{ ...bindings[1], port: 'open' }],
			states: states.slice(1)
		});
		expect(plan.issues.join(' ')).toMatch(/#open/);
		expect(plan.issues.join(' ')).toMatch(/loading/);
		expect(plan.issues.join(' ')).toMatch(/balance|open/);
		expect(verifyUi(plan, wave(source)).length).toBeGreaterThan(0);
	}));
test('rejects omitted controls, wrong handlers, swapped fields and hand-written glue', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		for (const bad of [
			source.replace('onclick={openCart}', 'onclick={total}'),
			source.replace('{total}</span>', '{openCart}</span>'),
			source.replace('{total}</span>', '42</span>'),
			source.replace(/<button.*button>/, ''),
			source + '<button>Other</button>',
			source + '<button data-action="openCart" onclick={openCart}>Unplanned</button>',
			source + '<div data-field="total">{total}</div>',
			source + '<input name="email">',
			source.replace('</script>', 'fetch("/api/cart")</script>'),
			source.replace('{openCart}>', '{()=>openCart()}>'),
			source.replace('total}=$props', 'total,extra}=$props')
		]) {
			expect(verifyUi(plan, wave(bad)), bad).not.toEqual([]);
		}
	}));
test('rechecks a committed plan and detects drift in a supplying module', () =>
	withTempRepo((repo) => {
		const plan = ready(repo.root);
		const wiringPath = 'output/build-plans/Cart/ui-wiring.json';
		write(repo.root, wiringPath, JSON.stringify(plan));
		const planPath = 'output/build-plans/Cart/plan.json';
		const approvedPlan = { name: 'Cart', uiWiring: plan };
		write(repo.root, planPath, JSON.stringify(approvedPlan));
		repo.git('add', '-f', '.');
		repo.git('commit', '-qm', 'pin');
		const request = { name: 'Cart', planCommit: repo.git('rev-parse', 'HEAD'), wiringPath };
		expect(readWiring(repo.root, request)).toEqual(plan);
		expect(readWiring(repo.root, { name: 'Cart', planPath })).toEqual(plan);
		expect(() =>
			readWiring(repo.root, { name: 'Cart', planPath, planSha256: '0'.repeat(64) })
		).toThrow();
		write(repo.root, modulePath, readFileSync(join(repo.root, modulePath), 'utf8') + ' // changed');
		expect(() => readWiring(repo.root, request)).toThrow();
		expect(() => readWiring(repo.root, { name: 'Cart', planPath })).toThrow(/stale/);
		expect(() => readWiring(repo.root, { ...request, name: 'Other' })).toThrow();
	}));

test('a declared missing factory permits a pinned page draft but never an assembly binding', () =>
	withTempRepo((repo) => {
		const plan = planUi(repo.root, 'Cart', inventory, { bindings, states });
		expect(plan.issues).toEqual([]);
		expect(plan.bindings).toHaveLength(2);
		expect(plan.bindings[0].moduleSha256).toBeNull();
		const visual = source
			.replace('onclick={openCart}', 'disabled')
			.replace('openCart,total', 'total=0');
		expect(verifyUi(plan, wave(visual), { shared: [] })).toEqual([]);
		for (const invalid of [
			visual + '<button>New</button>',
			visual.replace('total=0', 'other,total=0'),
			visual.replace('disabled', 'onclick={()=>fetch("/") }')
		])
			expect(verifyUi(plan, wave(invalid), { shared: [] })).not.toEqual([]);
		expect(wiringSheet(plan)).toContain('Missing factory');
		const planPath = 'plans/Cart/plan.json',
			wiringPath = 'plans/Cart/ui-wiring.json';
		const bytes = JSON.stringify({ name: 'Cart' });
		write(repo.root, planPath, bytes);
		repo.git('add', '.');
		repo.git('commit', '-qm', 'approve plan');
		const planCommit = repo.git('rev-parse', 'HEAD');
		write(repo.root, wiringPath, JSON.stringify(plan));
		repo.git('add', '.');
		repo.git('commit', '-qm', 'approve mappings');
		const request = {
			name: 'Cart',
			planPath,
			planCommit,
			planSha256: digest(bytes),
			wiringPath,
			wiringCommit: repo.git('rev-parse', 'HEAD')
		};
		expect(readWiring(repo.root, request)).toEqual(plan);
		expect(() => bindUi(plan, path, { read: vi.fn(), dispatch: vi.fn() })).toThrow(/registration/i);
		expect(() => bindingModule(plan)).toThrow(/registration/i);
		expect(
			planUi(repo.root, 'Cart', inventory, { bindings: bindings.slice(1), states }).issues.join(' ')
		).toContain('Unmapped action');
		expect(
			planUi(repo.root, 'Cart', inventory, {
				bindings: bindings.map((b) => ({ ...b, step: 'unresolved' })),
				states
			}).issues.length
		).toBeGreaterThan(0);
		write(repo.root, planPath, JSON.stringify({ name: 'Cart', rev: 2 }));
		repo.git('add', '.');
		repo.git('commit', '-qm', 'different page revision');
		expect(() =>
			readWiring(repo.root, { ...request, wiringCommit: repo.git('rev-parse', 'HEAD') })
		).toThrow();
	}));

test('allows inline type specifiers but reports a runtime component import in a draft', () =>
	withTempRepo((repo) => {
		const plan = planUi(repo.root, 'Cart', inventory, { bindings, states });
		const withImport = (prefix: string) =>
			source.replace('let {openCart', prefix + '; let {openCart');
		expect(
			verifyUi(plan, wave(withImport('import { type Row } from "./row.types"')), { shared: [] })
		).toEqual([]);
		expect(
			verifyUi(plan, wave(withImport('import Tile from "./Tile.svelte"')), { shared: [] }).join()
		).toMatch(/runtime import/i);
	}));

test('the generated plan declares buildable parts and preserves section and reuse evidence', () =>
	withTempRepo(({ root }) => {
		const plan = ready(root);
		const sections = [{ id: 'totals', title: 'Cart totals', content: 'Display balance' }];
		const shared = [{ name: 'Money', usedInSections: ['totals'] }];
		const saved = JSON.parse(
			planDocument(plan, { 'plan-sections output': sections, 'plan-shared output': shared })
		);
		expect(saved).toMatchObject({
			schemaVersion: 1,
			name: 'Cart',
			parts: ['Cart'],
			sections: [{ id: 'Cart', path, content: expect.stringContaining('Display balance') }],
			designSections: sections,
			selectedShared: shared
		});
	}));
