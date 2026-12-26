import { expect, test } from 'vitest';
import { z } from 'zod';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import {
	inventoryItems,
	planningInventory
} from '../src/commands/development-tooling/factory-command/uiWiringInventory';

test('requires populated planner inventories and preserves additional fields', async () => {
	const spec = { name: 'UIPlanFactory', steps: [] };
	const key = 'element-inventory';
	const data = { [key]: { artboards: [{ name: 'Inbox', elements: [{ label: 'Review' }] }] } };
	const inventory = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ schema, model }) => {
				const invalid = ['text only', {}, { artboards: [] }, { artboards: [{ name: 7 }] }];
				for (const value of invalid) expect(schema.safeParse({ [key]: value }).success).toBe(false);
				return { model, costUsd: 0, data: schema.parse(data) };
			}
		},
		{ id: 'infer-data', outputs: [key] },
		{ model: 'claude-haiku-5-5', effort: 'max' },
		{ [key]: { artboards: [{ name: 'Login' }] } }
	);
	await expect(inventory({ prompt: 'Inventory', facts: {} })).resolves.toEqual(data);
	const ui = { name: 'UIPlanFactory', steps: [] };
	const label = 'infer-data output: non-visual data and behaviour needs';
	const png = 'iVBORw0KGgo' + 'A'.repeat(410980);
	const facts = {
		'DOM element inventory': [{ selector: 'button.review' }],
		'artboard captures': [{ png }],
		'step-receipts': [{ png }]
	};
	const infer = paidStepModel(
		{
			spec: ui,
			ledger: runLedger(ui),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ model, prompt, schema }) => {
				expect.soft(prompt.length).toBeLessThan(2000);
				expect(prompt).toContain('button.review');
				const json = z.toJSONSchema(schema, { io: 'input' });
				expect(Object.keys(json.properties ?? {})).toEqual(['field0', 'field1']);
				expect(prompt).toContain(label);
				return { model, costUsd: 0, data: { field0: 'Review', field1: 'Keep' } };
			}
		},
		{ id: 'infer-data', outputs: [label, 'field0'] },
		{ model: 'claude-haiku-5-5', effort: 'max' },
		{ [label]: 'Example', field0: 'Example' }
	);
	expect(await infer({ prompt: 'Infer from inventory only', facts })).toEqual({
		[label]: 'Review',
		field0: 'Keep'
	});
	expect(facts['artboard captures'][0].png).toBe(png);
});

test('deduplicates DOM element inventory and domElements by element id so one element produces one binding', () => {
	const inv = planningInventory({
		'DOM element inventory': [
			{ tag: 'button', id: 'nav-tasks', selector: 'button#nav-tasks.nav-item' },
			{ tag: 'button', id: 'account-btn', selector: 'button#account-btn.acct-btn' }
		],
		domElements: [
			{ tag: 'button', selector: '#nav-tasks', label: 'Tasks' },
			{ tag: 'button', selector: '#account-btn', label: 'Account' }
		]
	});
	const items = inventoryItems(inv);
	expect(items).toHaveLength(2);
	expect(items.find((i) => i.selector === '#nav-tasks')).toMatchObject({
		kind: 'route',
		label: 'Tasks',
		route: '/tasks'
	});
	expect(items.find((i) => i.selector === '#account-btn')).toMatchObject({
		kind: 'action',
		label: 'Account'
	});
});

test('planningInventory excludes shell context-frame chrome for framed pages while keeping page controls and component shell', () => {
	const dom = [
		{ tag: 'a', selector: 'a#brand-logo.brand', label: 'Harness logo' },
		{ tag: 'button', selector: 'button#scope-work.scope-btn', label: 'Work' },
		{ tag: 'button', selector: 'button#nav-tasks.nav-item', label: 'Tasks' },
		{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' },
		{ tag: 'button', selector: 'button#chief-btn.chief-btn', label: 'Chief of Staff' },
		{ tag: 'button', selector: 'button#open-inbox.ny-review', label: 'Open inbox' }
	];
	const pageInv = inventoryItems(
		planningInventory({
			kind: 'page',
			manifest: { contextFrame: 'designs/pages/HubPagesShell.json' },
			'DOM element inventory': dom
		})
	);
	expect(pageInv).toHaveLength(1);
	expect(pageInv[0]).toMatchObject({
		selector: 'button#open-inbox.ny-review',
		label: 'Open inbox'
	});

	const shellInv = inventoryItems(
		planningInventory({
			kind: 'component',
			manifest: { contextFrame: 'designs/pages/HubPagesShell.json' },
			'DOM element inventory': dom
		})
	);
	expect(shellInv).toHaveLength(6);
});
