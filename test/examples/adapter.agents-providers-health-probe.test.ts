import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { HealthProbeAdapter } from '../../src/adapters/agents-providers/HealthProbeAdapter';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';

const UNIT_ID = 'adapter.agents-providers-health-probe';
const SYMBOL = 'HealthProbeAdapter';
const TARGET = 'https://example.test/health';

function mockFetch(run: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
	return Object.assign(vi.fn(run), { preconnect() {} });
}

/** Runs an action and describes any thrown or rejected error as plain data. */
async function failureOf(action: () => unknown): Promise<{ kind: string; message: string }> {
	try {
		await action();
		return { kind: 'none', message: '' };
	} catch (error) {
		return {
			kind: error instanceof ProjectAssistantError ? 'ProjectAssistantError' : 'other',
			message: error instanceof Error ? error.message : String(error)
		};
	}
}

test('Probes a named HTTPS target and reports its status', async () => {
	const call = mockFetch(async () => new Response(null, { status: 204 }));
	const adapter = new HealthProbeAdapter({ web: TARGET }, call);
	const result = await adapter.probe('web');
	const [requested, options] = call.mock.calls[0] ?? [];
	const fetchRequest = {
		url: requested,
		method: options?.method,
		redirect: options?.redirect,
		signal: options?.signal instanceof AbortSignal
	};
	expect(adapter.names()).toEqual(['web']);
	expect(result).toMatchObject({ name: 'web', url: TARGET, status: 204 });
	expect(typeof result.latencyMs).toBe('number');
	expect(call).toHaveBeenCalledWith(
		TARGET,
		expect.objectContaining({
			method: 'GET',
			redirect: 'manual',
			signal: expect.any(AbortSignal)
		})
	);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'probes-named-https-target',
			evidence: 'examples-cases',
			file: 'probes-named-https-target.json'
		},
		[
			{
				name: 'names lists the configured target names',
				input: { targets: { web: TARGET } },
				output: adapter.names()
			},
			{
				name: 'probe reports the HTTPS status with a numeric latency',
				input: { name: 'web' },
				output: { ...result, latencyMs: typeof result.latencyMs }
			},
			{
				name: 'fetch receives a manual-redirect GET with an abort signal',
				input: { url: TARGET },
				output: fetchRequest
			}
		]
	);
});

test('Reports unreachable when the fetch fails', async () => {
	const call = mockFetch(async () => {
		throw new Error('offline');
	});
	const adapter = new HealthProbeAdapter({ web: TARGET }, call);
	const result = await adapter.probe('web');
	expect(result).toMatchObject({ name: 'web', url: TARGET, status: 'unreachable' });
	expect(typeof result.latencyMs).toBe('number');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'failed-fetch-is-unreachable',
			evidence: 'examples-cases',
			file: 'failed-fetch-is-unreachable.json'
		},
		[
			{
				name: 'rejected fetch yields an unreachable status',
				input: { name: 'web', fetchError: 'offline' },
				output: { ...result, latencyMs: typeof result.latencyMs }
			}
		]
	);
});

test('Refuses plain HTTP targets and unknown names', async () => {
	const call = mockFetch(async () => new Response(null, { status: 200 }));
	const refused = await failureOf(
		() => new HealthProbeAdapter({ web: 'http://example.test' }, call)
	);
	const adapter = new HealthProbeAdapter({ web: TARGET }, call);
	const unknown = await failureOf(() => adapter.probe('api'));
	expect(refused).toEqual({
		kind: 'ProjectAssistantError',
		message: 'Health URLs must use HTTPS.'
	});
	expect(unknown).toEqual({ kind: 'ProjectAssistantError', message: 'Unknown health target.' });
	expect(call).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'http-or-unknown-target-refused',
			evidence: 'examples-cases',
			file: 'http-or-unknown-target-refused.json'
		},
		[
			{
				name: 'plain HTTP target is refused at construction',
				input: { targets: { web: 'http://example.test' } },
				error: refused
			},
			{
				name: 'unknown target name is refused',
				input: { name: 'api' },
				error: unknown
			},
			{
				name: 'fetch is never called for a refused probe',
				input: { name: 'api' },
				output: { fetchCalls: call.mock.calls.length }
			}
		]
	);
});
