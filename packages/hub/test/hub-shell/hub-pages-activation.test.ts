import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubPagesActivation from '../../src/components/projects-sessions/HubPagesActivation.svelte';
import { resolveHubPagesActivation } from '../../src/components/projects-sessions/hubPagesActivation';
import type {
	HubAdapter,
	HubAssemblyDeps,
	HubAssemblyManifest,
	HubStepRegistry
} from '../../src/components/projects-sessions/HubPagesActivation.types';
import { executeHandleWorkScope } from '../../../../output/built-factories/HubPagesShellFactory/steps/handle-work-scope/handle-work-scope';
import { executeLoadValue as homeLoadValue } from '../../../../output/built-factories/HomeFactory/steps/load-value/load-value';

// Signed-in activation: real manifest rows and real generated steps (trimmed
// to the rows under test); the adapter double only stands in for the
// authorized Hub boundary apilive implements for the live layout. Activation
// must fail closed to the original children: no sample defaults, no partial
// bags, and no adapter traffic while signed out or on an unmapped path.
const hubRoot = fileURLToPath(new URL('../../', import.meta.url));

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

const asStep = (fn: unknown): HubStepRegistry[string] => fn as HubStepRegistry[string];

function realSteps(): HubStepRegistry {
	return {
		'HomeFactory::load-value': asStep(homeLoadValue),
		'HubPagesShellFactory::handle-work-scope': asStep(executeHandleWorkScope)
	};
}

function recordingAdapter(fail = false): { adapter: HubAdapter; calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		adapter: {
			request: async ({ method, path }) => {
				calls.push(`${method} ${path}`);
				if (fail) throw new Error('supplied boundary unavailable');
				return { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } };
			}
		}
	};
}

const completeDeps = (adapter: HubAdapter): HubAssemblyDeps => ({
	manifest: trimmed(['HubPagesShell', 'workScope'], ['Home', 'value']),
	steps: realSteps(),
	adapter
});

const children = createRawSnippet(() => ({ render: () => '<p>original page</p>' }));

describe('resolveHubPagesActivation', () => {
	test('signed-in complete real bag activates with strict props', async () => {
		const { adapter, calls } = recordingAdapter();
		const props = await resolveHubPagesActivation(completeDeps(adapter), 'actor-1', '/home');
		expect(props?.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
		expect(typeof props?.shell?.workScope).toBe('function');
		expect(calls).toEqual(['GET /api/hub-home']);
	});

	test('signed-out, unloaded registry, and unmapped paths never call the adapter', async () => {
		const { adapter, calls } = recordingAdapter();
		const deps = completeDeps(adapter);
		expect(await resolveHubPagesActivation(deps, null, '/home')).toBeNull();
		expect(await resolveHubPagesActivation(deps, '', '/home')).toBeNull();
		expect(await resolveHubPagesActivation(null, 'actor-1', '/home')).toBeNull();
		expect(await resolveHubPagesActivation(deps, 'actor-1', '/tracker-overview')).toBeNull();
		expect(await resolveHubPagesActivation(deps, 'actor-1', '/no-such-route')).toBeNull();
		expect(calls).toEqual([]);
	});

	test('strict failure keeps original experience with no partial props', async () => {
		const failing = recordingAdapter(true);
		expect(
			await resolveHubPagesActivation(completeDeps(failing.adapter), 'actor-1', '/home')
		).toBeNull();
		const missingStep = recordingAdapter();
		const deps = completeDeps(missingStep.adapter);
		const steps = { ...deps.steps };
		delete steps['HomeFactory::load-value'];
		expect(await resolveHubPagesActivation({ ...deps, steps }, 'actor-1', '/home')).toBeNull();
	});
});

describe('HubPagesActivation rendering', () => {
	test('signed-out and pending signed-in renders render only the original children', () => {
		const { adapter } = recordingAdapter();
		for (const actorId of [null, 'actor-1'] as const) {
			const body = render(HubPagesActivation, {
				props: { children, pathname: '/home', actorId, deps: completeDeps(adapter) }
			}).body;
			expect(body).toContain('<p>original page</p>');
			expect(body).not.toContain('id="brand-logo"');
			expect(body).not.toContain('72% quota remaining');
		}
	});

	test('signed-in unmapped path renders only the original children', () => {
		const { adapter } = recordingAdapter();
		const body = render(HubPagesActivation, {
			props: {
				children,
				pathname: '/tracker-overview',
				actorId: 'actor-1',
				deps: completeDeps(adapter)
			}
		}).body;
		expect(body).toContain('<p>original page</p>');
		expect(body).not.toContain('id="brand-logo"');
	});
});
