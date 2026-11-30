import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { HealthProbeAdapter } from '../../src/adapters/agents-providers/HealthProbeAdapter';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';

const unitId = 'adapter.agents-providers-health-probe';
const symbol = 'HealthProbeAdapter';
const evidence = 'examples-cases';

type Cases = Parameters<typeof recordExampleCases>[1];

function record(state: string, cases: Cases): void {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

function build(targets: Record<string, string>, call = vi.fn()): HealthProbeAdapter {
	return new HealthProbeAdapter(targets, call as never);
}

afterEach(() => {
	vi.restoreAllMocks();
});

test('every configured URL must be HTTPS', () => {
	const mixed = { a: 'https://example.com/h', b: 'http://example.com/h' };
	const malformed = { a: 'not a url' };
	const accepted = { a: 'https://example.com/h' };
	expect(() => build(mixed)).toThrow(ProjectAssistantError);
	expect(() => build(mixed)).toThrow('Health URLs must use HTTPS.');
	expect(() => build(malformed)).toThrow(ProjectAssistantError);
	expect(() => build(malformed)).toThrow('Health URLs must use HTTPS.');
	expect(build(accepted).names()).toEqual(['a']);
	record('non-https-refused', [
		{
			name: 'mixed http and https targets are refused',
			input: mixed,
			error: 'Health URLs must use HTTPS.'
		},
		{ name: 'malformed url is refused', input: malformed, error: 'Health URLs must use HTTPS.' },
		{ name: 'https-only target is accepted', input: accepted, output: ['a'] }
	]);
});

test('names lists the configured targets', () => {
	const ordered = { zeta: 'https://example.com/z', alpha: 'https://example.com/a' };
	expect(build(ordered).names()).toEqual(['zeta', 'alpha']);
	expect(build({}).names()).toEqual([]);
	record('names-in-order', [
		{ name: 'targets keep insertion order', input: ordered, output: ['zeta', 'alpha'] },
		{ name: 'no targets gives an empty list', input: {}, output: [] }
	]);
});

test('an unknown name is refused without fetching', async () => {
	const call = vi.fn();
	const adapter = build({ api: 'https://example.com/h' }, call);
	await expect(adapter.probe('other')).rejects.toThrow('Unknown health target.');
	await expect(adapter.probe('other')).rejects.toBeInstanceOf(ProjectAssistantError);
	expect(call).not.toHaveBeenCalled();
	record('unknown-target', [
		{ name: 'unknown name is refused', input: 'other', error: 'Unknown health target.' }
	]);
});

test('a probe reports status and latency and does not follow redirects', async () => {
	vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1250);
	const call = vi.fn(async () => ({ status: 302 }));
	const result = await build({ api: 'https://example.com/h' }, call).probe('api');
	expect(result).toEqual({
		name: 'api',
		url: 'https://example.com/h',
		status: 302,
		latencyMs: 250
	});
	expect(call).toHaveBeenCalledTimes(1);
	const [url, options] = call.mock.calls[0] as unknown as [string, RequestInit];
	expect(url).toBe('https://example.com/h');
	expect(options.method).toBe('GET');
	expect(options.redirect).toBe('manual');
	expect(options.signal).toBeInstanceOf(AbortSignal);
	record('success-status-latency', [
		{ name: 'api probe reports 302 after 250 ms', input: { name: 'api' }, output: result }
	]);
});

test('a rejected fetch is reported as unreachable', async () => {
	vi.spyOn(Date, 'now').mockReturnValueOnce(10).mockReturnValueOnce(40);
	const call = vi.fn(async () => {
		throw new Error('boom');
	});
	const result = await build({ api: 'https://example.com/h' }, call).probe('api');
	expect(result).toEqual({
		name: 'api',
		url: 'https://example.com/h',
		status: 'unreachable',
		latencyMs: 30
	});
	record('fetch-failure-unreachable', [
		{ name: 'rejected fetch is unreachable', input: { name: 'api' }, output: result }
	]);
});
