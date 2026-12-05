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

const day = 86_400_000;
const refreshMs = 300_000;
const start = 100_000_000;
const scanner = vi.mocked(readQuotaTranscriptUsage);
const unitId = 'service.projects-sessions-tracker-native-runtime-service-local-tracker-quota-usage';
const recordCases = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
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

beforeEach(() => {
	scanner.mockReset();
});

async function flush() {
	for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

function quotaRuns(rows: unknown[] = []) {
	return { localQuotaAttempts: vi.fn((_since: number): unknown[] => rows) };
}

function reader(runs = quotaRuns(), options: object = {}) {
	return { runs, read: localTrackerQuotaUsage(runs as never, options as never) };
}

const ownerRows = [
	{ node: 'n1', item_id: 'item01', auto_token: 'tok', attempt: 1, model: 'm' },
	{ node: 'n1', item_id: 'item02', auto_token: null, attempt: 1 },
	{ node: 'n1', item_id: 'item03', auto_token: 't', attempt: null }
];

test('first-undefined-then-cached: scan runs off the call path', async () => {
	const { runs, read } = reader();
	const signal = new AbortController().signal;
	scanner.mockResolvedValueOnce('r1' as never);
	expect(read(start, signal)).toBeUndefined();
	await flush();
	expect(read(start + 1, signal)).toBe('r1');
	expect(scanner).toHaveBeenCalledTimes(1);
	expect(scanner.mock.calls[0]?.[2]).toBe(start);
	expect(runs.localQuotaAttempts).toHaveBeenCalledWith(start - day);
	recordCases('first-undefined-then-cached', [
		{
			name: 'first call starts the scan, no reading',
			input: { at: start },
			output: { reading: null }
		},
		{ name: 'later call returns the scan', input: { at: start + 1 }, output: { reading: 'r1' } }
	]);
});

test('refresh-interval: a new scan starts only after five minutes', async () => {
	const { read } = reader();
	const signal = new AbortController().signal;
	scanner.mockResolvedValueOnce('r1' as never).mockResolvedValueOnce('r2' as never);
	read(start, signal);
	await flush();
	expect(read(start + refreshMs - 1, signal)).toBe('r1');
	await flush();
	expect(scanner).toHaveBeenCalledTimes(1);
	expect(read(start + refreshMs, signal)).toBe('r1');
	await flush();
	expect(scanner).toHaveBeenCalledTimes(2);
	expect(read(start + refreshMs + 1, signal)).toBe('r2');
	recordCases('refresh-interval', [
		{
			name: 'before five minutes keeps one scan',
			input: { at: start + refreshMs - 1 },
			output: { scans: 1 }
		},
		{
			name: 'at five minutes starts scan two',
			input: { at: start + refreshMs },
			output: { scans: 2, reading: 'r1' }
		},
		{
			name: 'next call returns scan two',
			input: { at: start + refreshMs + 1 },
			output: { reading: 'r2' }
		}
	]);
});

test('no-overlap: a pending scan is not duplicated', async () => {
	const { read } = reader();
	const signal = new AbortController().signal;
	scanner.mockReturnValue(new Promise(() => undefined) as never);
	read(start, signal);
	await flush();
	read(start + 600_000, signal);
	await flush();
	expect(scanner).toHaveBeenCalledTimes(1);
	recordCases('no-overlap', [
		{
			name: 'call while scan pending starts nothing',
			input: { at: start + 600_000 },
			output: { scans: 1 }
		}
	]);
});

test('failure-keeps-previous: a failed scan keeps the earlier reading', async () => {
	const { read } = reader();
	const signal = new AbortController().signal;
	scanner
		.mockResolvedValueOnce('r1' as never)
		.mockRejectedValueOnce(new Error('transcript scan failed'))
		.mockResolvedValueOnce('r3' as never);
	read(start, signal);
	await flush();
	expect(read(start + refreshMs, signal)).toBe('r1');
	await flush();
	expect(read(start + refreshMs + 1, signal)).toBe('r1');
	expect(read(start + 2 * refreshMs, signal)).toBe('r1');
	await flush();
	expect(scanner).toHaveBeenCalledTimes(3);
	expect(read(start + 2 * refreshMs + 1, signal)).toBe('r3');
	recordCases('failure-keeps-previous', [
		{
			name: 'failed scan does not throw',
			input: { at: start + refreshMs },
			output: { reading: 'r1' }
		},
		{
			name: 'previous reading survives',
			input: { at: start + refreshMs + 1 },
			output: { reading: 'r1' }
		},
		{
			name: 'third scan replaces the reading',
			input: { at: start + 2 * refreshMs + 1 },
			output: { reading: 'r3' }
		}
	]);
});

test('aborted: an aborted signal starts no scan and discards an in-flight result', async () => {
	const { read } = reader();
	expect(read(start, AbortSignal.abort())).toBeUndefined();
	await flush();
	expect(scanner).not.toHaveBeenCalled();

	const controller = new AbortController();
	let resolveScan: (reading: unknown) => void = () => undefined;
	scanner.mockReturnValueOnce(
		new Promise((resolve) => {
			resolveScan = resolve;
		}) as never
	);
	const inFlight = reader();
	inFlight.read(start, controller.signal);
	await flush();
	controller.abort();
	resolveScan('r1');
	await flush();
	expect(inFlight.read(start + 1, new AbortController().signal)).toBeUndefined();
	recordCases('aborted', [
		{
			name: 'pre-aborted signal starts no scan',
			input: { at: start, aborted: true },
			output: { scans: 0 }
		},
		{
			name: 'in-flight result discarded after abort',
			input: { at: start + 1 },
			output: { reading: null }
		}
	]);
});

test('roots-and-owners: passes transcript roots and attempt owners to the scanner', async () => {
	const options = {
		hostEffects: {
			launch: { managed: { native: { profile: '/fake/profile' } } },
			watchdog: { transcriptRoots: ['/fake/extra'] }
		}
	};
	const { runs, read } = reader(quotaRuns(ownerRows), options);
	scanner.mockResolvedValueOnce('r1' as never);
	read(start, new AbortController().signal);
	await flush();
	expect(runs.localQuotaAttempts).toHaveBeenCalledWith(start - day);
	const [roots, owners] = scanner.mock.calls[0] ?? [];
	expect(roots).toEqual({
		claude: ['/fake/home/.claude/projects'],
		codex: ['/fake/home/.codex/sessions', '/fake/profile/.codex/sessions', '/fake/extra'],
		gemini: ['/fake/home/.gemini/tmp', '/fake/home/.gemini/antigravity-cli/brain']
	});
	const key = createHash('sha256')
		.update(JSON.stringify(['n1', JSON.stringify(['item01', 'tok', 1])]))
		.digest('hex');
	expect(owners).toEqual(new Map([[key, { itemId: 'item01', model: 'm' }]]));

	scanner.mockResolvedValueOnce('r2' as never);
	reader(quotaRuns(ownerRows), {}).read(start, new AbortController().signal);
	await flush();
	expect(scanner.mock.calls[1]?.[0]?.codex).toEqual(['/fake/home/.codex/sessions']);
	recordCases('roots-and-owners', [
		{
			name: 'managed profile and watchdog roots reach the scanner',
			input: { options, rows: ownerRows },
			output: { roots, owners: [[key, { itemId: 'item01', model: 'm' }]] }
		},
		{
			name: 'no launch options keeps default codex root',
			input: { options: {} },
			output: { codex: ['/fake/home/.codex/sessions'] }
		}
	]);
});
