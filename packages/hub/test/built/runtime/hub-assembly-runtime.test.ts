import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubPages from '../../../src/built/HubPages.svelte';
import {
	createHubAssemblyRuntime,
	flattenHubAssemblyManifest,
	HubAssemblyError,
	resolveHubAssembly
} from '../../../src/built/runtime/hubAssemblyRuntime';
import type {
	HubAdapter,
	HubAssemblyBinding,
	HubAssemblyManifest,
	HubAssemblyPlan,
	HubStepExecute,
	HubStepRegistry
} from '../../../src/built/runtime/hubAssemblyRuntime.types';
import { executeLoadValue as homeLoadValue } from '../../../../../output/built-factories/HomeFactory/steps/load-value/load-value';
import { executeLoadCount4 as plansLoadCount4 } from '../../../../../output/built-factories/PlansFactory/steps/load-count4/load-count4';
import { executeHandleManage } from '../../../../../output/built-factories/HubSettingsPageFactory/steps/handle-manage/handle-manage';
import { executeLoadMacApp } from '../../../../../output/built-factories/HubSettingsPageFactory/steps/load-mac-app/load-mac-app';
import { executeLoadValue as settingsLoadValue } from '../../../../../output/built-factories/HubSettingsPageFactory/steps/load-value/load-value';
import { executeLoadAccountIdentityNameAvatar } from '../../../../../output/built-factories/HubPagesShellFactory/steps/load-account-identity-name-avatar/load-account-identity-name-avatar';

// Focused runtime tests: bindings come only from the plan ui-wiring files
// (aggregated here exactly as the portable manifest will carry them) and
// every step is a real generated module. The adapter double only stands in
// for the authorized Hub boundary the caller injects in production; it
// records requests and returns caller-supplied data, inventing no props.

const root = fileURLToPath(new URL('../../../../../', import.meta.url));

interface WiringPlan {
	target: string;
	bindings: HubAssemblyPlan['bindings'];
}

function planFor(name: string): HubAssemblyPlan {
	const plan = JSON.parse(
		readFileSync(join(root, 'output/ember', name, 'ui-wiring.json'), 'utf8')
	) as WiringPlan;
	return { plan: name, target: plan.target, bindings: plan.bindings };
}

function manifestFor(...names: string[]): HubAssemblyManifest {
	const plans = names.map(planFor);
	return {
		version: 1,
		bindingCount: plans.reduce((total, plan) => total + plan.bindings.length, 0),
		excluded: [],
		plans
	};
}

function only(manifest: HubAssemblyManifest, target: string, prop: string): HubAssemblyManifest {
	const plan = manifest.plans.find((entry) => entry.target === target) as HubAssemblyPlan;
	return {
		version: 1,
		bindingCount: 1,
		excluded: [],
		plans: [{ ...plan, bindings: plan.bindings.filter((binding) => binding.prop === prop) }]
	};
}

/** Wrap flat rows back into a portable-shape manifest grouped by target (tamper tests only). */
function manifestOfRows(rows: HubAssemblyBinding[]): HubAssemblyManifest {
	const byTarget = new Map<string, HubAssemblyPlan>();
	for (const row of rows) {
		const plan = byTarget.get(row.target) ?? { plan: row.target, target: row.target, bindings: [] };
		plan.bindings.push(row);
		byTarget.set(row.target, plan);
	}
	const plans = [...byTarget.values()];
	return { version: 1, bindingCount: rows.length, excluded: [], plans };
}

function rowOf(manifest: HubAssemblyManifest, prop: string): HubAssemblyBinding {
	return flattenHubAssemblyManifest(manifest).find(
		(binding) => binding.prop === prop
	) as HubAssemblyBinding;
}

const asStep = (fn: unknown): HubStepExecute => fn as HubStepExecute;

function realSteps(): HubStepRegistry {
	return {
		'HomeFactory::load-value': asStep(homeLoadValue),
		'HubHomePageFactory::load-value': asStep(homeLoadValue),
		'HubPlansPageFactory::load-count4': asStep(plansLoadCount4),
		'HubSettingsPageFactory::handle-manage': asStep(executeHandleManage),
		'HubSettingsPageFactory::load-mac-app': asStep(executeLoadMacApp),
		'HubSettingsPageFactory::load-value': asStep(settingsLoadValue),
		'HubPagesShellFactory::load-account-identity-name-avatar': asStep(
			executeLoadAccountIdentityNameAvatar
		)
	};
}

interface RecordedRequest {
	method: string;
	path: string;
}

function recordingAdapter(options: {
	byPath?: Record<string, unknown>;
	local?: Record<string, Record<string, unknown>>;
}): { adapter: HubAdapter; calls: RecordedRequest[] } {
	const calls: RecordedRequest[] = [];
	const adapter: HubAdapter = {
		request: async ({ method, path }) => {
			calls.push({ method, path });
			const key = `${method} ${path.split('?')[0]}`;
			if (!(key in (options.byPath ?? {}))) throw new Error(`no fixture for ${key}`);
			return (options.byPath ?? {})[key];
		},
		localInput: (binding) => options.local?.[`${binding.factory}::${binding.step}`]
	};
	return { adapter, calls };
}

const homeManifest = manifestFor('Home');
const plansManifest = manifestFor('Plans');
const settingsManifest = manifestFor('Settings');
const shellManifest = manifestFor('HubPagesShell-2');

describe('hub assembly runtime', () => {
	test('home field resolves through the real HomeFactory load-value step', async () => {
		const { adapter, calls } = recordingAdapter({
			byPath: {
				'GET /api/hub-home': { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } }
			}
		});
		const result = await resolveHubAssembly(
			{ manifest: only(homeManifest, 'HubHomePage', 'value'), steps: realSteps(), adapter },
			{ page: 'home' }
		);
		expect(result.failures).toEqual([]);
		expect(result.props.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
		expect(calls).toEqual([{ method: 'GET', path: '/api/hub-home' }]);
	});

	test('resolved home props render through the real HubPages composition', async () => {
		const { adapter } = recordingAdapter({
			byPath: {
				'GET /api/hub-home': { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } }
			}
		});
		const { props } = await resolveHubAssembly(
			{ manifest: only(homeManifest, 'HubHomePage', 'value'), steps: realSteps(), adapter },
			{ page: 'home' }
		);
		const body = render(HubPages, { props }).body;
		expect(body).toContain('5 linked computers · 10% quota remaining');
	});

	test('plans count4 resolves locally through the real PlansFactory step, with no API call', async () => {
		const { adapter, calls } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [{}, {}, {}] } }
		});
		const result = await resolveHubAssembly(
			{ manifest: plansManifest, steps: realSteps(), adapter },
			{ route: '/plans' }
		);
		expect(result.props.views?.plans?.count4).toBe(3);
		expect(calls).toEqual([]);
		expect(result.failures.filter((failure) => failure.prop === 'count4')).toEqual([]);
	});

	test('settings value falls back to the single step output entry', async () => {
		const { adapter } = recordingAdapter({
			local: { 'HubSettingsPageFactory::load-value': { value: 'sentinel-device' } }
		});
		const result = await resolveHubAssembly(
			{ manifest: only(settingsManifest, 'HubSettingsPage', 'value'), steps: realSteps(), adapter },
			{ page: 'settings' }
		);
		expect(result.props.views?.settings?.value).toBe('sentinel-device');
		expect(result.failures).toEqual([]);
	});

	test('object step output fails closed instead of reaching a prop', async () => {
		const { adapter } = recordingAdapter({
			byPath: { 'GET /api/project-overview': { macApp: 'Mac App' } }
		});
		const result = await resolveHubAssembly(
			{
				manifest: only(settingsManifest, 'HubSettingsPage', 'macApp'),
				steps: realSteps(),
				adapter
			},
			{ page: 'settings' }
		);
		expect(result.props.views?.settings?.macApp).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'macApp', code: 'OUTPUT_NOT_SCALAR' })
		]);
	});

	test('shell identity object output fails closed', async () => {
		const { adapter } = recordingAdapter({
			byPath: {
				'GET /api/hub-home': {
					accountIdentityRequest: { name: 'Ada', avatarUrl: 'https://example.test/a.png' }
				}
			}
		});
		const manifest = only(shellManifest, 'HubPagesShell', 'accountIdentityNameAvatar');
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'home' }
		);
		expect(result.props.shell?.accountIdentityNameAvatar).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'accountIdentityNameAvatar', code: 'OUTPUT_NOT_SCALAR' })
		]);
	});

	test('manage action runs the real step then its descriptor request via the adapter', async () => {
		const { adapter, calls } = recordingAdapter({
			byPath: { 'GET /api/hub-home': { manage: 'settings' } }
		});
		const result = await resolveHubAssembly(
			{
				manifest: only(settingsManifest, 'HubSettingsPage', 'manage'),
				steps: realSteps(),
				adapter
			},
			{ page: 'settings' }
		);
		const manage = result.props.views?.settings?.manage;
		expect(typeof manage).toBe('function');
		await manage?.();
		expect(calls).toEqual([
			{ method: 'GET', path: '/api/hub-home' },
			{ method: 'GET', path: '/api/hub-home' }
		]);
	});

	test('action rejects with HubAssemblyError when the real step fails, with no descriptor call', async () => {
		const { adapter, calls } = recordingAdapter({ byPath: { 'GET /api/hub-home': {} } });
		const result = await resolveHubAssembly(
			{
				manifest: only(settingsManifest, 'HubSettingsPage', 'manage'),
				steps: realSteps(),
				adapter
			},
			{ page: 'settings' }
		);
		await expect(result.props.views?.settings?.manage?.()).rejects.toMatchObject({
			name: 'HubAssemblyError',
			code: 'STEP_ERROR'
		});
		expect(calls).toEqual([{ method: 'GET', path: '/api/hub-home' }]);
	});

	test('missing registry step omits the prop and records STEP_MISSING', async () => {
		const { adapter } = recordingAdapter({});
		const result = await resolveHubAssembly(
			{
				manifest: only(settingsManifest, 'HubSettingsPage', 'lightMode'),
				steps: realSteps(),
				adapter
			},
			{ page: 'settings' }
		);
		expect(result.props.views?.settings?.lightMode).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'lightMode', code: 'STEP_MISSING' })
		]);
	});

	test('missing local input fails closed without calling the step or the adapter', async () => {
		const { adapter, calls } = recordingAdapter({});
		const result = await resolveHubAssembly(
			{ manifest: plansManifest, steps: realSteps(), adapter },
			{ page: 'plans' }
		);
		expect(result.props.views?.plans?.count4).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'count4', code: 'LOCAL_INPUT_MISSING' })
		]);
		expect(calls).toEqual([]);
	});

	test('unusable apiRequest never reaches the adapter', async () => {
		const manifest = manifestOfRows([
			{ ...rowOf(plansManifest, 'count4'), apiRequest: 'GET https://example.com/leak' }
		]);
		const { adapter, calls } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [] } }
		});
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'plans' }
		);
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'count4', code: 'BAD_API_REQUEST' })
		]);
		expect(calls).toEqual([]);
	});

	test('module path mismatch is rejected as a string check, never loaded', async () => {
		const manifest = manifestOfRows([
			{
				...rowOf(plansManifest, 'count4'),
				module: 'output/built-factories/Elsewhere/steps/load-count4/load-count4.ts'
			}
		]);
		const { adapter, calls } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [] } }
		});
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'plans' }
		);
		expect(result.props.views?.plans?.count4).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'count4', code: 'MODULE_MISMATCH' })
		]);
		expect(calls).toEqual([]);
	});

	test('duplicate plan prop omits the prop entirely', async () => {
		const row = rowOf(plansManifest, 'count4');
		const manifest = manifestOfRows([row, { ...row }]);
		const { adapter } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [{}] } }
		});
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'plans' }
		);
		expect(result.props.views?.plans?.count4).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'count4', code: 'DUPLICATE_PROP' })
		]);
	});

	test('unknown target and kind fail closed', async () => {
		const row = rowOf(plansManifest, 'count4');
		const manifest = manifestOfRows([
			{ ...row, target: 'NopePage' },
			{ ...row, kind: 'teleport' }
		]);
		const { adapter } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [{}] } }
		});
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'plans' }
		);
		expect(result.failures.map((failure) => failure.code)).toEqual([
			'UNKNOWN_TARGET',
			'UNKNOWN_KIND'
		]);
	});

	test('only the active page resolves; shell route bindings stay silent', async () => {
		const manifest = manifestFor('Home', 'Plans', 'HubPagesShell-2');
		const { adapter } = recordingAdapter({
			local: { 'HubPlansPageFactory::load-count4': { plans: [{}] } }
		});
		const runtime = createHubAssemblyRuntime({ manifest, steps: realSteps(), adapter });
		const result = await runtime.resolve({ page: 'plans' });
		expect(result.props.views?.plans?.count4).toBe(1);
		expect(result.props.views?.home).toBeUndefined();
		expect(result.failures.some((failure) => failure.target === 'HubHomePage')).toBe(false);
		expect(result.failures.some((failure) => failure.code === 'UNKNOWN_KIND')).toBe(false);
	});

	test('adapter failure on a field records ADAPTER_ERROR and omits the prop', async () => {
		const { adapter } = recordingAdapter({});
		const result = await resolveHubAssembly(
			{ manifest: only(homeManifest, 'HubHomePage', 'value'), steps: realSteps(), adapter },
			{ page: 'home' }
		);
		expect(result.props.views?.home?.value).toBeUndefined();
		expect(result.failures).toEqual([
			expect.objectContaining({ prop: 'value', code: 'ADAPTER_ERROR' })
		]);
	});

	test('the landed portable manifest flattens with no unknown targets and resolves home', async () => {
		const manifest = JSON.parse(
			readFileSync(join(root, 'packages/hub/specification/hub-pages-command-bindings.json'), 'utf8')
		) as HubAssemblyManifest;
		const rows = flattenHubAssemblyManifest(manifest);
		expect(rows.length).toBe(manifest.bindingCount);
		expect(manifest.bindingCount).toBe(109);
		expect(manifest.excluded).toEqual([]);

		const { adapter } = recordingAdapter({
			byPath: {
				'GET /api/hub-home': { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } }
			}
		});
		const result = await resolveHubAssembly(
			{ manifest, steps: realSteps(), adapter },
			{ page: 'home' }
		);
		expect(result.failures.filter((failure) => failure.code === 'UNKNOWN_TARGET')).toEqual([]);
		expect(result.props.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
	});

	test('HubAssemblyError carries only a code and message', () => {
		const error = new HubAssemblyError('STEP_ERROR', 'step failed');
		expect(error).toBeInstanceOf(Error);
		expect(error.code).toBe('STEP_ERROR');
	});
});
