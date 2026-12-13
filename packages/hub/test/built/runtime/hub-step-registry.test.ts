import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
	flattenHubAssemblyManifest,
	resolveHubAssembly
} from '../../../src/built/runtime/hubAssemblyRuntime';
import {
	buildHubStepRegistry,
	expectedStepExport,
	loadHubStepRegistry
} from '../../../src/built/runtime/hubStepRegistry';
import type { HubAdapter } from '../../../src/built/runtime/hubAssemblyRuntime.types';
import type {
	HubAssemblyManifest,
	HubStepModuleMap
} from '../../../src/built/runtime/hubStepRegistry.types';

// Focused registry tests: the manifest and every step module are the real
// portable manifest and the real generated modules under
// output/built-factories. Callable means each registered execute function
// runs the real module code on an empty input bag: it either returns a
// record or rejects with its own coded validation error. No expected step
// output is invented. Synthetic loader maps below only exercise builder
// rejection paths; the builder never calls those functions.

const hubRoot = fileURLToPath(new URL('../../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	return JSON.parse(
		readFileSync(join(hubRoot, 'specification/hub-pages-command-bindings.json'), 'utf8')
	) as HubAssemblyManifest;
}

function nonrouteRows(manifest: HubAssemblyManifest) {
	return flattenHubAssemblyManifest(manifest).filter((binding) => binding.kind !== 'route');
}

const count4Module = 'output/built-factories/PlansFactory/steps/load-count4/load-count4.ts';
const globKey = `../../../../../${count4Module}`;

function oneRowManifest(mutate: (row: Record<string, unknown>) => void): HubAssemblyManifest {
	const row = nonrouteRows(realManifest()).find(
		(binding) => binding.factory === 'PlansFactory' && binding.prop === 'count4'
	) as unknown as Record<string, unknown>;
	const clone: Record<string, unknown> = { ...row };
	mutate(clone);
	const binding = clone as unknown as HubAssemblyManifest['plans'][number]['bindings'][number];
	return {
		version: 1,
		bindingCount: 1,
		excluded: [],
		plans: [{ plan: 'Plans', target: 'HubPlansPage', bindings: [binding] }]
	};
}

const sentinelExecute = async (): Promise<Record<string, unknown>> => ({});

describe('hub step registry from the portable manifest', () => {
	test('every nonroute pin resolves to a callable real step', async () => {
		const manifest = realManifest();
		const rows = nonrouteRows(manifest);
		expect(rows).toHaveLength(78);
		const expectedKeys = [...new Set(rows.map((b) => `${b.factory}::${b.step}`))].sort();
		expect(expectedKeys).toHaveLength(64);

		const loaded = await loadHubStepRegistry(manifest);
		expect(loaded.failures).toEqual([]);
		expect(Object.keys(loaded.steps).sort()).toEqual(expectedKeys);

		const bad: string[] = [];
		for (const key of expectedKeys) {
			const step = loaded.steps[key];
			if (typeof step !== 'function') {
				bad.push(`${key}: not a function`);
				continue;
			}
			try {
				const output: unknown = await step({});
				if (!output || typeof output !== 'object' || Array.isArray(output)) {
					bad.push(`${key}: returned a non-record`);
				}
			} catch (error) {
				const coded =
					error instanceof Error &&
					!(error instanceof TypeError) &&
					typeof (error as { code?: unknown }).code === 'string';
				if (!coded) bad.push(`${key}: uncoded failure ${String(error)}`);
			}
		}
		expect(bad).toEqual([]);
	});

	test('loading is deterministic across runs', async () => {
		const manifest = realManifest();
		const first = await loadHubStepRegistry(manifest);
		const second = await loadHubStepRegistry(manifest);
		expect(Object.keys(second.steps)).toEqual(Object.keys(first.steps));
		expect(second.failures).toEqual(first.failures);
	});
});

describe('hub step registry runtime integration', () => {
	test('registry plugs into the unchanged runtime with no missing steps', async () => {
		const manifest = realManifest();
		const { steps, failures } = await loadHubStepRegistry(manifest);
		expect(failures).toEqual([]);
		const adapter: HubAdapter = {
			request: async ({ path }) =>
				path.split('?')[0] === '/api/hub-home'
					? { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } }
					: {},
			localInput: () => ({})
		};
		const result = await resolveHubAssembly({ manifest, steps, adapter }, { page: 'home' });
		expect(result.props.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
		expect(result.failures.map((failure) => failure.code)).not.toContain('STEP_MISSING');
		expect(result.failures.map((failure) => failure.code)).not.toContain('MODULE_MISMATCH');
	});
});

describe('hub step registry allowlist rejection', () => {
	test('missing discovered module fails closed', async () => {
		const loaded = await buildHubStepRegistry(
			oneRowManifest(() => {}),
			{}
		);
		expect(loaded.steps).toEqual({});
		expect(loaded.failures).toEqual([
			expect.objectContaining({ code: 'STEP_MODULE_MISSING', module: count4Module })
		]);
	});

	test('module path mismatch never calls a loader', async () => {
		let calls = 0;
		const modules: HubStepModuleMap = {
			[globKey]: async () => {
				calls += 1;
				return { [expectedStepExport('load-count4')]: sentinelExecute };
			}
		};
		const manifest = oneRowManifest((row) => {
			row.module = 'output/built-factories/Elsewhere/steps/load-count4/load-count4.ts';
		});
		const loaded = await buildHubStepRegistry(manifest, modules);
		expect(loaded.steps).toEqual({});
		expect(loaded.failures).toEqual([expect.objectContaining({ code: 'MODULE_MISMATCH' })]);
		expect(calls).toBe(0);
	});

	test('non-allowlisted discovered modules are never loaded', async () => {
		let extraCalls = 0;
		const modules: HubStepModuleMap = {
			[globKey]: async () => ({ [expectedStepExport('load-count4')]: sentinelExecute }),
			'../../../../../output/built-factories/BuildFactory/steps/generate-part/generate-part.ts':
				async () => {
					extraCalls += 1;
					throw new Error('unrelated module must not load');
				}
		};
		const loaded = await buildHubStepRegistry(
			oneRowManifest(() => {}),
			modules
		);
		expect(loaded.failures).toEqual([]);
		expect(Object.keys(loaded.steps)).toEqual(['PlansFactory::load-count4']);
		expect(extraCalls).toBe(0);
	});
});

describe('hub step registry load rejection', () => {
	test('missing execute export and load failure fail closed', async () => {
		const noExport = await buildHubStepRegistry(
			oneRowManifest(() => {}),
			{
				[globKey]: async () => ({})
			}
		);
		expect(noExport.steps).toEqual({});
		expect(noExport.failures).toEqual([expect.objectContaining({ code: 'STEP_EXPORT_MISSING' })]);

		const failed = await buildHubStepRegistry(
			oneRowManifest(() => {}),
			{
				[globKey]: async () => {
					throw new Error('load broke');
				}
			}
		);
		expect(failed.steps).toEqual({});
		expect(failed.failures).toEqual([expect.objectContaining({ code: 'STEP_MODULE_LOAD_FAILED' })]);
	});

	test('route-only manifest_allowlist is empty with no failures', async () => {
		const manifest = realManifest();
		const routesOnly: HubAssemblyManifest = {
			version: 1,
			bindingCount: 0,
			excluded: [],
			plans: manifest.plans.map((plan) => ({
				...plan,
				bindings: plan.bindings.filter((binding) => binding.kind === 'route')
			}))
		};
		const loaded = await buildHubStepRegistry(routesOnly, {});
		expect(loaded).toEqual({ steps: {}, failures: [] });
	});
});
