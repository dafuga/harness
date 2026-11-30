import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { HealthProbeAdapter } from '../../src/adapters/agents-providers/HealthProbeAdapter';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';

const unitId = 'adapter.agents-providers-health-probe';
const symbol = 'HealthProbeAdapter';

afterEach(() => {
	vi.restoreAllMocks();
});

function captureSync(run: () => unknown): unknown {
	try {
		run();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

async function captureRejection(run: () => Promise<unknown>): Promise<unknown> {
	try {
		await run();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

function fetchDouble(
	implementation: (url: string, options: RequestInit) => Promise<{ status: number }>
) {
	return vi.fn(implementation);
}

function stubFetch(): typeof fetch {
	return vi.fn() as unknown as typeof fetch;
}

test('non-https-refused rejects any configured URL that is not HTTPS', () => {
	const mixed = { a: 'https://example.com/h', b: 'http://example.com/h' };
	const invalid = { a: 'not a url' };
	const mixedError = captureSync(() => new HealthProbeAdapter(mixed, stubFetch()));
	const invalidError = captureSync(() => new HealthProbeAdapter(invalid, stubFetch()));
	expect(mixedError).toBeInstanceOf(ProjectAssistantError);
	expect((mixedError as Error).message).toBe('Health URLs must use HTTPS.');
	expect(invalidError).toBeInstanceOf(ProjectAssistantError);
	expect((invalidError as Error).message).toBe('Health URLs must use HTTPS.');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'non-https-refused',
			evidence: 'examples-cases',
			file: 'non-https-refused.json'
		},
		[
			{ name: 'http target is refused', input: mixed, error: 'Health URLs must use HTTPS.' },
			{ name: 'non-URL target is refused', input: invalid, error: 'Health URLs must use HTTPS.' }
		]
	);
});

test('names-in-order lists configured targets in insertion order', () => {
	const ordered = new HealthProbeAdapter(
		{ zeta: 'https://example.com/z', alpha: 'https://example.com/a' },
		stubFetch()
	);
	const empty = new HealthProbeAdapter({}, stubFetch());
	expect(ordered.names()).toEqual(['zeta', 'alpha']);
	expect(empty.names()).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'names-in-order',
			evidence: 'examples-cases',
			file: 'names-in-order.json'
		},
		[
			{
				name: 'targets keep insertion order',
				input: { zeta: 'https://example.com/z', alpha: 'https://example.com/a' },
				output: ['zeta', 'alpha']
			},
			{ name: 'no targets yields no names', input: {}, output: [] }
		]
	);
});

test('unknown-target refuses an unknown name without fetching', async () => {
	const call = stubFetch();
	const adapter = new HealthProbeAdapter({ api: 'https://example.com/h' }, call);
	const error = await captureRejection(() => adapter.probe('other'));
	expect(error).toBeInstanceOf(ProjectAssistantError);
	expect((error as Error).message).toBe('Unknown health target.');
	expect(call).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unknown-target',
			evidence: 'examples-cases',
			file: 'unknown-target.json'
		},
		[
			{
				name: 'unlisted name is refused',
				input: { name: 'other' },
				error: 'Unknown health target.'
			},
			{ name: 'fetch is not attempted', input: { calls: 0 }, output: { fetched: false } }
		]
	);
});

test('success-status-latency reports status and latency without following redirects', async () => {
	vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1250);
	const call = fetchDouble(async () => ({ status: 302 }));
	const result = await new HealthProbeAdapter(
		{ api: 'https://example.com/h' },
		call as never
	).probe('api');
	expect(result).toEqual({
		name: 'api',
		url: 'https://example.com/h',
		status: 302,
		latencyMs: 250
	});
	expect(call).toHaveBeenCalledTimes(1);
	const [url, options] = call.mock.calls[0];
	expect(url).toBe('https://example.com/h');
	expect(options.method).toBe('GET');
	expect(options.redirect).toBe('manual');
	expect(options.signal).toBeInstanceOf(AbortSignal);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'success-status-latency',
			evidence: 'examples-cases',
			file: 'success-status-latency.json'
		},
		[
			{
				name: 'probe reports the 302 status and 250ms latency',
				input: { name: 'api', url: 'https://example.com/h' },
				output: result
			},
			{
				name: 'single manual GET is issued to the target',
				input: { url: 'https://example.com/h' },
				output: {
					calls: 1,
					url,
					method: options.method,
					redirect: options.redirect,
					signalIsAbortSignal: true
				}
			}
		]
	);
});

test('fetch-failure-unreachable reports a rejected fetch as unreachable', async () => {
	vi.spyOn(Date, 'now').mockReturnValueOnce(10).mockReturnValueOnce(40);
	const call = vi.fn(async (): Promise<{ status: number }> => {
		throw new Error('boom');
	});
	const result = await new HealthProbeAdapter(
		{ api: 'https://example.com/h' },
		call as never
	).probe('api');
	expect(result).toEqual({
		name: 'api',
		url: 'https://example.com/h',
		status: 'unreachable',
		latencyMs: 30
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'fetch-failure-unreachable',
			evidence: 'examples-cases',
			file: 'fetch-failure-unreachable.json'
		},
		[
			{
				name: 'rejected fetch is reported unreachable with elapsed latency',
				input: { name: 'api', url: 'https://example.com/h', fetchError: 'boom' },
				output: result
			}
		]
	);
});
