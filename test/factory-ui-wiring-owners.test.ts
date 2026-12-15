import * as browserLoader from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { shootSheetPng } from '../src/commands/development-tooling/factory-command/factoryPlanTable';
import { mergeInferredProposal } from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { wireStep } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';

import { test, expect, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { planningInventory } from '../src/commands/development-tooling/factory-command/uiWiringInventory';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { planDocument } from '../src/commands/development-tooling/factory-command/uiWiringSheet';

function planningStep(root: string, id: string, reply: Record<string, unknown>) {
	const cfg = {
		root,
		mock: false,
		spec: { name: 'UIPlanFactory', steps: [] },
		stepsDir: root,
		outDir: root
	};
	const wrap = wireStep(cfg, { bag: {} } as FactoryRunContext, { outDir: root }, id);
	return wrap({ actions: {}, fn: async () => reply }).fn;
}
test('live planning expands collapsed anchors and pins the module owning a local close action', () =>
	withTempRepo(async ({ root }) => {
		const routes = 'packages/hub/src/utils/projects-sessions/explorerRoutes.ts';
		const module = 'packages/reports/src/built/components/Usage.svelte';
		for (const [path, content] of [
			[
				routes,
				"export const routes = [{pattern:'/projects/:id/parts/pages'}, {pattern:'/projects/:id/parts/components'}]"
			],
			[module, '<script>function close(){}</script><button onclick={close}>Close</button>']
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		const html =
			'<a class="stat" href="#pages">Pages</a><a class="stat" href="#components">Components</a><button class="close">Close</button><details><summary>Info</summary></details>';
		const input = { name: 'Usage', manifest: { page: 'Usage', artboards: [{ html }] } };
		const result = await planningStep(root, 'load-and-capture', {
			'DOM element inventory': [
				{ tag: 'a', selector: 'a.stat' },
				{ tag: 'button', selector: 'button.close' },
				{ tag: 'summary', selector: 'summary' }
			]
		})(input, {});
		const data = { ...input, ...(result as Record<string, unknown>) };
		const plan = planUi(root, 'Usage', planningInventory(data), proposeUiWiring(root, data));
		expect(plan.issues).toEqual([]);
		expect(plan.bindings.map((b) => b.step)).toEqual([
			'/projects/:id/parts/pages',
			'/projects/:id/parts/components',
			'close',
			'toggle'
		]);
		expect(plan.bindings[2]).toMatchObject({ module, moduleSha256: expect.any(String) });
		expect(plan.bindings[3]).toMatchObject({ ownership: 'new' });
		expect(JSON.stringify(result)).toContain('live-route');
	}));

test('a component cannot plan itself as a dependency or publish two paths for one owner', () =>
	withTempRepo(async ({ root }) => {
		const path = 'packages/reports/src/built/components/Usage.svelte';
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), '<script>function close(){}</script>');
		const reply = await planningStep(root, 'load-and-capture', {
			'shared library index': [{ name: 'Usage', path }, { name: 'CloseButton' }]
		})({ manifest: { page: 'Usage' }, kind: 'component', name: 'Usage' }, {});
		expect(reply).toMatchObject({ 'shared library index': [{ name: 'CloseButton' }] });
	}));
test('the generated plan declares buildable parts and preserves section and reuse evidence', () =>
	withTempRepo(({ root }) => {
		const path = 'src/Cart.svelte';
		const states = uiStates.map((name) => ({ name, when: name, shows: name }));
		const plan = planUi(root, 'Cart', [], {
			states,
			bindings: [
				{
					kind: 'route',
					factory: 'route',
					step: '/cart',
					port: 'navigate',
					selector: 'a',
					label: 'Cart',
					component: path,
					prop: 'cart'
				}
			]
		});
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

test('one repeated list links each row through a single parameterized route', () =>
	withTempRepo(async ({ root }) => {
		const file = join(root, 'packages/hub/src/utils/projects-sessions/explorerRoutes.ts');
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(
			file,
			"export const routes = [{pattern:'/projects/:id/parts/factories/:partId'}]"
		);
		const manifest = {
			page: 'ProjectFactories',
			artboards: [{ html: '<a class="card" href="#">First</a><a class="card" href="#">Second</a>' }]
		};
		const result = await planningStep(root, 'load-and-capture', {
			'DOM element inventory': [{ tag: 'a', selector: 'a.card' }]
		})({ manifest }, {});
		expect(result).toMatchObject({
			'DOM element inventory': [
				{ selector: 'a.card', route: '/projects/:id/parts/factories/:partId' }
			]
		});
	}));

test('the quota view is a single live prop even with multiple inferred data fields', () =>
	withTempRepo(({ root }) => {
		const component = 'packages/reports/src/built/components/HubQuotaRing.svelte';
		for (const [path, content] of [
			[
				component,
				'<script lang="ts">let { view }: { view: ReturnType<typeof quotaRing> } = $props(); function close(){}</script>'
			],
			[
				'designs/factories/ReadQuota/factory.json',
				JSON.stringify({
					name: 'ReadQuota',
					steps: [{ id: 'read-quota', outputs: ['quota', 'quotaUsage'] }]
				})
			],
			[
				'output/built-factories/ReadQuota/steps/read-quota/read-quota.ts',
				'export async function executeReadQuota() {}'
			]
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		const input = { name: 'HubQuotaRing', kind: 'component', manifest: { page: 'HubQuotaRing' } };
		const result = mergeInferredProposal(root, input, {
			bindings: ['quota', 'quotaUsage'].map((prop) => ({
				kind: 'field',
				selector: '.' + prop,
				label: prop,
				prop,
				component,
				factory: 'ReadQuota',
				step: 'read-quota',
				port: prop
			}))
		});
		expect(result.bindings).toMatchObject([
			{ prop: 'view', factory: 'ReadQuota', port: 'quota', component }
		]);
	}));

test('sheet capture retries just one launch timeout and still requires a working browser', async () => {
	const launch = vi
		.fn()
		.mockRejectedValueOnce(Object.assign(new Error('launch timeout'), { name: 'TimeoutError' }))
		.mockRejectedValue(new Error('browser unavailable'));
	const stub = vi
		.spyOn(browserLoader, 'loadChromium')
		.mockResolvedValue({ launch } as unknown as Awaited<
			ReturnType<typeof browserLoader.loadChromium>
		>);
	try {
		await expect(shootSheetPng('root', '', 1440, 'sheet.png')).rejects.toThrow(
			'browser unavailable'
		);
		expect(launch).toHaveBeenCalledTimes(2);
		await expect(shootSheetPng('root', '', 1440, 'sheet.png')).rejects.toThrow(
			'browser unavailable'
		);
		expect(launch).toHaveBeenCalledTimes(3);
	} finally {
		stub.mockRestore();
	}
});
