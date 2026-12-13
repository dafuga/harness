import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
	createHubAssemblyStrictRuntime,
	HubAssemblyStrictError,
	hubAssemblyTargetScope,
	resolveHubAssemblyStrict,
	validateHubAssemblyComplete
} from '$reports/built/runtime/hubAssemblyStrict';
import type {
	HubAdapter,
	HubAssemblyManifest,
	HubAssemblyPlan,
	HubPagesProps,
	HubStepExecute,
	HubStepRegistry
} from '$reports/built/runtime/hubAssemblyStrict.types';
import { executeHandleWorkScope } from '../../../../../output/built-factories/HubPagesShellFactory/steps/handle-work-scope/handle-work-scope';
import { executeLoadValue as homeLoadValue } from '../../../../../output/built-factories/HomeFactory/steps/load-value/load-value';
import { executeLoadCount4 as plansLoadCount4 } from '../../../../../output/built-factories/PlansFactory/steps/load-count4/load-count4';
import { executeLoadMacApp } from '../../../../../output/built-factories/HubSettingsPageFactory/steps/load-mac-app/load-mac-app';

// Strict tests: real manifest rows and real generated steps (trimmed to
// the rows under test); the adapter double only stands in for the
// authorized Hub boundary. Hand-built props appear only in direct
// validator tests, where null/wrong-typed bag entries are the subject.
const hubRoot = fileURLToPath(new URL('../../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	return JSON.parse(
		readFileSync(join(hubRoot, '../reports/specification/hub-pages-command-bindings.json'), 'utf8')
	) as HubAssemblyManifest;
}

function trimmed(...wants: [target: string, prop: string][]): HubAssemblyManifest {
	const plans = realManifest().plans.flatMap((plan) => {
		const bindings = plan.bindings.filter((row) =>
			wants.some(([target, prop]) => target === plan.target && prop === row.prop)
		);
		return bindings.length ? [{ ...plan, bindings }] : [];
	});
	return { version: 1, bindingCount: plans.flatMap((p) => p.bindings).length, excluded: [], plans };
}

const planOf = (m: HubAssemblyManifest, target: string): HubAssemblyPlan =>
	m.plans.find((p) => p.target === target) as HubAssemblyPlan;
const clone = (m: HubAssemblyManifest): HubAssemblyManifest =>
	JSON.parse(JSON.stringify(m)) as HubAssemblyManifest;
const asStep = (fn: unknown): HubStepExecute => fn as HubStepExecute;

function realSteps(): HubStepRegistry {
	return {
		'HomeFactory::load-value': asStep(homeLoadValue),
		'HubPagesShellFactory::handle-work-scope': asStep(executeHandleWorkScope),
		'PlansFactory::load-count4': asStep(plansLoadCount4),
		'HubSettingsPageFactory::load-mac-app': asStep(executeLoadMacApp)
	};
}

type AdapterOpts = {
	byPath?: Record<string, unknown>;
	local?: Record<string, Record<string, unknown>>;
};

function recordingAdapter(options: AdapterOpts): {
	adapter: HubAdapter;
	calls: { method: string; path: string }[];
} {
	const calls: { method: string; path: string }[] = [];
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

async function strictError(promise: Promise<unknown>): Promise<HubAssemblyStrictError> {
	const error = await promise.then(
		() => null,
		(caught: unknown) => caught
	);
	expect(error).toBeInstanceOf(HubAssemblyStrictError);
	return error as HubAssemblyStrictError;
}

const noop = () => undefined;
const homeShell = trimmed(['HubPagesShell', 'workScope'], ['Home', 'value']);
const homeData = {
	'GET /api/hub-home': { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } }
};
const homeTwo = trimmed(['HubPagesShell', 'workScope'], ['Home', 'value'], ['Home', 'needsYou4']);
const hp = (home: Record<string, unknown>, shell: Record<string, unknown> = { workScope: noop }) =>
	({ shell, views: { home } }) as unknown as HubPagesProps;

describe('strict hub assembly resolver', () => {
	test('complete trimmed manifests resolve shell action plus page field (http and local)', async () => {
		const http = recordingAdapter({ byPath: homeData });
		const props = await resolveHubAssemblyStrict(
			{ manifest: homeShell, steps: realSteps(), adapter: http.adapter },
			{ route: '/home' }
		);
		expect(typeof props.shell?.workScope).toBe('function');
		expect(props.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
		expect(Object.keys(props.views ?? {})).toEqual(['home']);
		expect(http.calls).toEqual([{ method: 'GET', path: '/api/hub-home' }]);
		const plans = trimmed(['HubPagesShell', 'workScope'], ['HubPlansPage', 'count4']);
		const local = recordingAdapter({ local: { 'PlansFactory::load-count4': { plans: [{}, {}] } } });
		const runtime = createHubAssemblyStrictRuntime({
			manifest: plans,
			steps: realSteps(),
			adapter: local.adapter
		});
		expect((await runtime.resolve({ route: '/plans' })).views?.plans?.count4).toBe(2);
		expect(local.calls).toEqual([]);
	});

	test('unmapped paths, runtime failures, and missing actions reject with no partial props', async () => {
		const { adapter, calls } = recordingAdapter({ byPath: homeData });
		for (const input of [{ route: '/nope' }, {}, { page: 'home', route: '/plans' }] as const) {
			const error = await strictError(
				resolveHubAssemblyStrict({ manifest: homeShell, steps: realSteps(), adapter }, input)
			);
			expect(error.problems.map((p) => p.code)).toContain('UNMAPPED_ROUTE');
		}
		expect(calls).toEqual([]);
		const failing = recordingAdapter({});
		const adapterError = await strictError(
			resolveHubAssemblyStrict(
				{ manifest: homeShell, steps: realSteps(), adapter: failing.adapter },
				{ page: 'home' }
			)
		);
		expect(adapterError.failures).toEqual([
			expect.objectContaining({ prop: 'value', code: 'ADAPTER_ERROR' })
		]);
		expect('props' in adapterError).toBe(false);
		const steps = { ...realSteps() };
		delete steps['HubPagesShellFactory::handle-work-scope'];
		const missing = await strictError(
			resolveHubAssemblyStrict({ manifest: homeShell, steps, adapter }, { page: 'home' })
		);
		expect(missing.failures).toEqual([
			expect.objectContaining({ prop: 'workScope', code: 'STEP_MISSING' })
		]);
		const noShell = await strictError(
			resolveHubAssemblyStrict(
				{ manifest: trimmed(['Home', 'value']), steps: realSteps(), adapter },
				{ page: 'home' }
			)
		);
		expect(noShell.problems).toEqual([
			expect.objectContaining({ scope: 'shell', code: 'MISSING_BAG' })
		]);
	});

	test('an unsupported field output from a real step rejects the whole result', async () => {
		const manifest = trimmed(['HubPagesShell', 'workScope'], ['HubSettingsPage', 'macApp']);
		const { adapter } = recordingAdapter({
			byPath: { ...homeData, 'GET /api/project-overview': { macApp: 'Mac App' } }
		});
		const error = await strictError(
			resolveHubAssemblyStrict({ manifest, steps: realSteps(), adapter }, { page: 'settings' })
		);
		expect(error.failures).toEqual([
			expect.objectContaining({ prop: 'macApp', code: 'OUTPUT_NOT_SCALAR' })
		]);
	});

	test('duplicate, unknown-kind, and unknown-target bindings reject before adapter calls', async () => {
		const { adapter, calls } = recordingAdapter({ byPath: homeData });
		const duplicate = clone(homeShell);
		planOf(duplicate, 'Home').bindings.push({ ...planOf(duplicate, 'Home').bindings[0]! });
		const unknownKind = clone(homeShell);
		planOf(unknownKind, 'Home').bindings[0] = {
			...planOf(unknownKind, 'Home').bindings[0]!,
			kind: 'teleport'
		};
		for (const [manifest, code] of [
			[duplicate, 'DUPLICATE_PROP'],
			[unknownKind, 'UNKNOWN_KIND']
		] as const) {
			const error = await strictError(
				resolveHubAssemblyStrict({ manifest, steps: realSteps(), adapter }, { page: 'home' })
			);
			expect(error.problems).toEqual([expect.objectContaining({ code })]);
		}
		const unknownTarget = clone(homeShell);
		unknownTarget.plans.push({
			plan: 'Nope',
			target: 'NopePage',
			bindings: planOf(homeShell, 'Home').bindings
		});
		const error = await strictError(
			resolveHubAssemblyStrict(
				{ manifest: unknownTarget, steps: realSteps(), adapter },
				{ page: 'home' }
			)
		);
		expect(error.problems).toEqual([expect.objectContaining({ code: 'UNKNOWN_TARGET' })]);
		expect(calls).toEqual([]);
	});
});

describe('strict hub assembly validator', () => {
	test('rejects missing, null, and unsupported field and action values', () => {
		const cases: [HubPagesProps, string, string][] = [
			[hp({ value: 'x' }), 'MISSING_PROP', 'needsYou4'],
			[hp({ value: null, needsYou4: 1 }), 'NULL_PROP', 'value'],
			[hp({ value: true, needsYou4: 1 }), 'UNSUPPORTED_PROP_TYPE', 'value'],
			[hp({ value: {}, needsYou4: 1 }), 'UNSUPPORTED_PROP_TYPE', 'value'],
			[hp({ value: 'x', needsYou4: Number.NaN }), 'UNSUPPORTED_PROP_TYPE', 'needsYou4'],
			[
				hp({ value: 'x', needsYou4: 1 }, { workScope: 'open' }),
				'UNSUPPORTED_PROP_TYPE',
				'workScope'
			],
			[hp({ value: 'x', needsYou4: 1 }, {}), 'MISSING_PROP', 'workScope']
		];
		for (const [props, code, prop] of cases) {
			expect(validateHubAssemblyComplete(props, homeTwo, 'home')).toEqual([
				expect.objectContaining({ code, prop })
			]);
		}
		expect(validateHubAssemblyComplete(hp({ value: '', needsYou4: 0 }), homeTwo, 'home')).toEqual(
			[]
		);
	});

	test('rejects missing bags, unexpected props/views, bad pathname, and malformed manifests', () => {
		expect(validateHubAssemblyComplete({}, homeTwo, 'home').map((p) => p.code)).toEqual([
			'MISSING_BAG',
			'MISSING_BAG'
		]);
		const extra = {
			shell: { workScope: noop, pathname: '/home' },
			views: { home: { value: 'x', needsYou4: 1, bogus: 'y' }, plans: { count4: 1 } }
		} as unknown as HubPagesProps;
		expect(validateHubAssemblyComplete(extra, homeTwo, 'home')).toEqual([
			expect.objectContaining({ code: 'UNEXPECTED_PROP', prop: 'bogus' }),
			expect.objectContaining({ code: 'UNEXPECTED_VIEW', prop: 'plans' })
		]);
		const badPath = hp({ value: 'x', needsYou4: 1 }, { workScope: noop, pathname: 3 });
		expect(validateHubAssemblyComplete(badPath, homeTwo, 'home')).toEqual([
			expect.objectContaining({ code: 'UNSUPPORTED_PROP_TYPE', prop: 'pathname' })
		]);
		const malformed = {
			version: 1,
			bindingCount: 0,
			excluded: []
		} as unknown as HubAssemblyManifest;
		expect(
			validateHubAssemblyComplete(hp({ value: '', needsYou4: 0 }), malformed, 'home').map(
				(p) => p.code
			)
		).toEqual(['MALFORMED_MANIFEST', 'MISSING_BAG', 'MISSING_BAG']);
	});

	test('target scope covers every real target; the full real manifest is not yet complete', async () => {
		const manifest = realManifest();
		for (const plan of manifest.plans) expect(hubAssemblyTargetScope[plan.target]).toBeDefined();
		const { adapter } = recordingAdapter({
			byPath: {
				'GET /api/hub-home': {
					accountIdentityRequest: { name: 'Ada', avatarUrl: 'https://x.test/a.png' }
				}
			}
		});
		const error = await strictError(
			resolveHubAssemblyStrict({ manifest, steps: realSteps(), adapter }, { route: '/home' })
		);
		expect(error.failures.some((f) => f.prop === 'accountIdentityNameAvatar')).toBe(true);
	});
});
