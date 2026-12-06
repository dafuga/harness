import { createHash } from 'node:crypto';
import { setImmediate } from 'node:timers';
import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readQuotaTranscriptUsage } from '../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';
import { localTrackerQuotaUsage } from '../../src/services/projects-sessions/tracker-native-runtime-service/localTrackerQuotaUsage';

vi.mock(
	'../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage',
	() => ({
		readQuotaTranscriptUsage: vi.fn()
	})
);
vi.mock('node:os', async (orig) => ({ ...(await orig<object>()), homedir: () => '/fake/home' }));

const t = 100_000_000;
const scanner = vi.mocked(readQuotaTranscriptUsage);
const unitId = 'service.projects-sessions-tracker-native-runtime-service-local-tracker-quota-usage';

async function flush() {
	for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

function setup(rows: unknown[] = [], options: object = {}) {
	const runs = { localQuotaAttempts: vi.fn(() => rows) };
	const read = localTrackerQuotaUsage(runs as never, options as never);
	return { runs, read, signal: new AbortController().signal };
}

function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases(
		{
			unitId,
			symbol: 'localTrackerQuotaUsage',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

beforeEach(() => {
	scanner.mockReset();
});

test('the scan is off the call path and later calls return its result', async () => {
	scanner.mockResolvedValue('r1' as never);
	const { runs, read, signal } = setup();
	const first = read(t, signal);
	await flush();
	const second = read(t + 1, signal);
	expect(first).toBeUndefined();
	expect(second).toBe('r1');
	expect(scanner).toHaveBeenCalledTimes(1);
	expect(scanner.mock.calls[0]?.[2]).toBe(t);
	expect(runs.localQuotaAttempts).toHaveBeenCalledWith(t - 86_400_000);
	record('first-undefined-then-cached', [
		{ name: 'first call starts scan and returns undefined', input: { at: t }, output: first },
		{ name: 'later call returns the scan result', input: { at: t + 1 }, output: second }
	]);
});

test('a new scan starts only after five minutes', async () => {
	scanner.mockResolvedValueOnce('r1' as never).mockResolvedValueOnce('r2' as never);
	const { read, signal } = setup();
	read(t, signal);
	await flush();
	const beforeInterval = read(t + 299_999, signal);
	expect(scanner).toHaveBeenCalledTimes(1);
	const atInterval = read(t + 300_000, signal);
	await flush();
	const afterScan = read(t + 300_001, signal);
	expect(beforeInterval).toBe('r1');
	expect(atInterval).toBe('r1');
	expect(scanner).toHaveBeenCalledTimes(2);
	expect(afterScan).toBe('r2');
	record('refresh-interval', [
		{
			name: 'call before five minutes starts no scan',
			input: { at: t + 299_999 },
			output: beforeInterval
		},
		{
			name: 'call at five minutes starts scan two',
			input: { at: t + 300_000 },
			output: atInterval
		},
		{ name: 'next call returns the second scan', input: { at: t + 300_001 }, output: afterScan }
	]);
});

test('a pending scan is not duplicated', async () => {
	scanner.mockImplementation((() => new Promise(() => {})) as never);
	const { read, signal } = setup();
	read(t, signal);
	await flush();
	read(t + 600_000, signal);
	await flush();
	expect(scanner).toHaveBeenCalledTimes(1);
	record('no-overlap', [
		{
			name: 'second call while scan pending starts no scan',
			input: { at: t + 600_000 },
			output: undefined
		}
	]);
});

test('a failed scan keeps the earlier reading and does not throw', async () => {
	scanner
		.mockResolvedValueOnce('r1' as never)
		.mockRejectedValueOnce(new Error('scan failed'))
		.mockResolvedValueOnce('r3' as never);
	const { read, signal } = setup();
	read(t, signal);
	await flush();
	read(t + 300_000, signal);
	await flush();
	const kept = read(t + 300_001, signal);
	read(t + 600_000, signal);
	await flush();
	const recovered = read(t + 600_001, signal);
	expect(kept).toBe('r1');
	expect(scanner).toHaveBeenCalledTimes(3);
	expect(recovered).toBe('r3');
	record('failure-keeps-previous', [
		{
			name: 'reading after failed scan keeps earlier result',
			input: { at: t + 300_001 },
			output: kept
		},
		{ name: 'third scan replaces the reading', input: { at: t + 600_001 }, output: recovered }
	]);
});

test('an aborted signal starts no scan and discards an in-flight result', async () => {
	const aborted = AbortSignal.abort();
	const { read } = setup();
	const immediate = read(t, aborted);
	await flush();
	expect(immediate).toBeUndefined();
	expect(scanner).not.toHaveBeenCalled();

	let release: (value: unknown) => void = () => {};
	scanner.mockImplementation((() => new Promise((resolve) => (release = resolve))) as never);
	const controller = new AbortController();
	const late = setup();
	late.read(t, controller.signal);
	controller.abort();
	release('late');
	await flush();
	const afterAbort = late.read(t + 1, new AbortController().signal);
	expect(afterAbort).toBeUndefined();
	record('aborted', [
		{ name: 'aborted signal starts no scan', input: { at: t }, output: immediate },
		{ name: 'in-flight result is discarded after abort', input: { at: t + 1 }, output: afterAbort }
	]);
});

test('passes transcript roots and attempt owners to the scanner', async () => {
	scanner.mockResolvedValue('r1' as never);
	const rows = [
		{ node: 'n1', item_id: 'item01', auto_token: 'tok', attempt: 1, model: 'm' },
		{ node: 'n1', item_id: 'item02', auto_token: null, attempt: 1 },
		{ node: 'n1', item_id: 'item03', auto_token: 't', attempt: null }
	];
	const options = {
		hostEffects: {
			launch: { managed: { native: { profile: '/fake/profile' } } },
			watchdog: { transcriptRoots: ['/fake/extra'] }
		}
	};
	const { read, signal } = setup(rows, options);
	read(t, signal);
	await flush();
	const [roots, owners] = scanner.mock.calls[0] ?? [];
	const key = createHash('sha256')
		.update(JSON.stringify(['n1', JSON.stringify(['item01', 'tok', 1])]))
		.digest('hex');
	expect(roots).toEqual({
		claude: ['/fake/home/.claude/projects'],
		codex: ['/fake/home/.codex/sessions', '/fake/profile/.codex/sessions', '/fake/extra'],
		gemini: ['/fake/home/.gemini/tmp', '/fake/home/.gemini/antigravity-cli/brain']
	});
	expect(owners).toEqual(new Map([[key, { itemId: 'item01', model: 'm' }]]));
	const bare = setup();
	bare.read(t, bare.signal);
	await flush();
	expect(scanner.mock.calls[1]?.[0]).toEqual({
		claude: ['/fake/home/.claude/projects'],
		codex: ['/fake/home/.codex/sessions'],
		gemini: ['/fake/home/.gemini/tmp', '/fake/home/.gemini/antigravity-cli/brain']
	});
	record('roots-and-owners', [
		{ name: 'scanner receives configured transcript roots', input: { options }, output: roots },
		{
			name: 'owners map keys complete attempts only',
			input: { rows },
			output: [...(owners ?? new Map()).keys()]
		}
	]);
});
