import { test, expect, vi } from 'vitest';
import {
	createMacHubAdapter,
	hubRouteForPage,
	hubViewReady,
	resolveMacHubAssembly
} from '../src/utils/projects-sessions/hubAssemblyAdapter';
import type { HubRequestFn } from '../src/utils/projects-sessions/hubAssemblyAdapter.types';
import type { HubRequestInput } from '../src/models/development-tooling/DesktopBridge.types';

const hubHomeResponse = { linkedComputers: 2, quotaRemainingPercent: 80 };

test('hubRouteForPage names the active shell section for every page kind', () => {
	expect(hubRouteForPage('home')).toBe('/home');
	expect(hubRouteForPage('tasks')).toBe('/tasks');
	expect(hubRouteForPage('taskDetail')).toBe('/tasks/detail');
	expect(hubRouteForPage('projectDetail')).toBe('/projects/detail');
	expect(hubRouteForPage('needsYouAnswer')).toBe('/needs-you');
});

test('hubViewReady is true only for a supplied non-empty view bag', () => {
	expect(hubViewReady(undefined, 'home')).toBe(false);
	expect(hubViewReady({}, 'home')).toBe(false);
	expect(hubViewReady({ views: {} }, 'home')).toBe(false);
	expect(hubViewReady({ views: { home: {} } }, 'home')).toBe(false);
	expect(hubViewReady({ views: { home: { value: 'x' } } }, 'home')).toBe(true);
});

test('the Mac adapter forwards only method and path and supplies no local input', async () => {
	const hubRequest = vi.fn(async (_input: HubRequestInput) => hubHomeResponse);
	const adapter = createMacHubAdapter(hubRequest);
	expect(adapter.localInput).toBeUndefined();
	await adapter.request({ method: 'GET', path: '/api/hub-home' });
	expect(hubRequest).toHaveBeenCalledExactlyOnceWith({
		method: 'GET',
		path: '/api/hub-home'
	});
});

test('resolveMacHubAssembly runs the real home steps over the bridge request only', async () => {
	const seen: HubRequestInput[] = [];
	const hubRequest: HubRequestFn = async (input) => {
		seen.push(input);
		// The shape the generated steps read, as in the Hub runtime tests.
		return { hubHome: hubHomeResponse };
	};
	const result = await resolveMacHubAssembly(hubRequest, 'home');
	expect(seen.length).toBeGreaterThan(0);
	for (const input of seen) {
		expect(input.method).toMatch(/^(GET|POST|PUT|PATCH|DELETE)$/);
		expect(input.path).toMatch(/^\/api\/[a-z0-9][a-z0-9/_-]*$/);
	}
	expect(hubViewReady(result.props, 'home')).toBe(true);
	expect(result.props.views?.home?.value).toBe('2 linked computers · 80% quota remaining');
	for (const failure of result.failures) expect(typeof failure.code).toBe('string');
	expect(JSON.stringify(result.failures)).not.toContain('linked computers');
});

test('a failing bridge omits field props and wrapped actions resolve without throwing', async () => {
	const hubRequest = vi.fn(async () => {
		throw new Error('bridge down');
	});
	const result = await resolveMacHubAssembly(hubRequest, 'home');
	expect(hubViewReady(result.props, 'home')).toBe(false);
	expect(result.failures.some((failure) => failure.code === 'ADAPTER_ERROR')).toBe(true);
	const actions: (() => Promise<unknown>)[] = [];
	for (const bag of [result.props.shell, ...Object.values(result.props.views ?? {})])
		for (const value of Object.values(bag ?? {}))
			if (typeof value === 'function') actions.push(value as () => Promise<unknown>);
	expect(actions.length).toBeGreaterThan(0);
	for (const action of actions) await expect(action()).resolves.toBeUndefined();
});
