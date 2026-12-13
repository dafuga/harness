import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubPages from '../../src/built/HubPages.svelte';
import { resolveHubAssembly } from '../../src/built/runtime/hubAssemblyRuntime';
import type {
	HubAdapter,
	HubAssemblyManifest,
	HubStepRegistry
} from '../../src/built/runtime/hubAssemblyRuntime.types';
import HubShellHost from '../../src/components/projects-sessions/HubShellHost.svelte';
import { executeLoadValue as homeLoadValue } from '../../../../output/built-factories/HomeFactory/steps/load-value/load-value';
import { executeLoadAccountIdentityNameAvatar } from '../../../../output/built-factories/HubPagesShellFactory/steps/load-account-identity-name-avatar/load-account-identity-name-avatar';

// Standard Hub page tester assembly: the real HubShellHost frames the real
// HubPages composition (real shell, real pages) with props resolved by the
// real runtime bridge from the portable manifest and real factory steps.
// The adapter double only stands in for the authorized Hub boundary; it
// returns caller-supplied response data and invents no props. The live
// layout supplies no shell snippet, so production routes stay unchanged.
const hubRoot = fileURLToPath(new URL('../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	return JSON.parse(
		readFileSync(join(hubRoot, 'specification/hub-pages-command-bindings.json'), 'utf8')
	) as HubAssemblyManifest;
}

const asStep = (fn: unknown): HubStepRegistry[string] => fn as HubStepRegistry[string];

function realSteps(): HubStepRegistry {
	return {
		'HomeFactory::load-value': asStep(homeLoadValue),
		'HubHomePageFactory::load-value': asStep(homeLoadValue),
		'HubPagesShellFactory::load-account-identity-name-avatar': asStep(
			executeLoadAccountIdentityNameAvatar
		)
	};
}

function suppliedAdapter(): HubAdapter {
	return {
		request: async ({ method, path }) => {
			if (method === 'GET' && path.split('?')[0] === '/api/hub-home') {
				return { hubHome: { linkedComputers: 5, quotaRemainingPercent: 10 } };
			}
			throw new Error(`no supplied data for ${method} ${path}`);
		}
	};
}

function failingAdapter(): HubAdapter {
	return {
		request: async () => {
			throw new Error('supplied boundary unavailable');
		}
	};
}

function framedBody(props: Parameters<typeof render<typeof HubPages>>[1]['props']): string {
	const shell = createRawSnippet(() => ({
		render: () => render(HubPages, { props }).body
	}));
	const children = createRawSnippet(() => ({ render: () => '<p>page</p>' }));
	return render(HubShellHost, { props: { children, shell, pathname: '/home' } }).body;
}

describe('hub shell assembly through the page tester', () => {
	test('factory-backed home state renders in the real shell with the real host', async () => {
		const result = await resolveHubAssembly(
			{ manifest: realManifest(), steps: realSteps(), adapter: suppliedAdapter() },
			{ route: '/home' }
		);
		expect(result.props.views?.home?.value).toBe('5 linked computers · 10% quota remaining');
		const body = framedBody({ ...result.props, pathname: '/home' });
		expect(body).toContain('id="brand-logo"');
		expect(body).toContain('5 linked computers · 10% quota remaining');
		expect(body).not.toContain('72% quota remaining');
		expect(body).not.toContain('<p>page</p>');
	});

	test('a failed factory load renders the shell only, with no sample defaults', async () => {
		const result = await resolveHubAssembly(
			{ manifest: realManifest(), steps: realSteps(), adapter: failingAdapter() },
			{ route: '/home' }
		);
		expect(result.props.views?.home?.value).toBeUndefined();
		expect(result.failures).toContainEqual(
			expect.objectContaining({ prop: 'value', code: 'ADAPTER_ERROR' })
		);
		const body = framedBody({ ...result.props, pathname: '/home' });
		expect(body).toContain('id="brand-logo"');
		expect(body).not.toContain('id="ny-title"');
		expect(body).not.toContain('72% quota remaining');
	});
});
