import { createHash } from 'node:crypto';
import { truncateSync, utimesSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readQuotaTranscriptUsage } from '../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';
import { createTempDirectory } from '../support/temporary';

const UNIT = 'adapter.projects-sessions-tracker-quota-usage-read-quota-transcript-usage';
const SYMBOL = 'readQuotaTranscriptUsage';
const at = Date.parse('2026-01-02T12:00:00.000Z');
const emptyRoots = { claude: [], codex: [], gemini: [] };
const tempDirs: string[] = [];

afterEach(async () => {
	while (tempDirs.length) await rm(tempDirs.pop()!, { recursive: true, force: true });
});

async function tempRoot() {
	const dir = await createTempDirectory('harness-quota-read-');
	tempDirs.push(dir);
	return dir;
}

async function writeTranscript(path: string, body: string) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, body);
	utimesSync(path, at / 1000, at / 1000);
}

function claudeLine(id: string, ts: string, n: number) {
	return (
		JSON.stringify({
			type: 'assistant',
			timestamp: ts,
			message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: n } }
		}) + '\n'
	);
}

function sessionId(key: string) {
	return createHash('sha256').update(key).digest('hex').slice(0, 24);
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId: UNIT, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('A Claude transcript is summarized into hour and day windows', async () => {
	const dirC = await tempRoot();
	await writeTranscript(
		join(dirC, 'p', 's.jsonl'),
		claudeLine('m1', '2026-01-02T11:30:00.000Z', 1000000) +
			claudeLine('m2', '2026-01-02T02:00:00.000Z', 5) +
			claudeLine('old', '2026-01-01T11:00:00.000Z', 9)
	);
	const r = await readQuotaTranscriptUsage(
		{ claude: [dirC], codex: [], gemini: [] },
		new Map(),
		at
	);
	expect(r.at).toBe(at);
	expect(r.sources).toEqual(['claude']);
	expect(r.hour.models).toEqual([
		{ model: 'Claude Sonnet', tokens: 1000000, weight: 2, unpricedTokens: 0 }
	]);
	expect(r.hour.consumers).toEqual([
		{ session: sessionId('claude:s'), tokens: 1000000, weight: 2, unpricedTokens: 0 }
	]);
	expect(r.day.models[0]?.tokens).toBe(1000005);
	record('claude-reading', [
		{ name: 'hour window models', input: { at }, output: r.hour.models },
		{ name: 'day window models', input: { at }, output: r.day.models }
	]);
});

test('Usage is attributed to the owning item and subagent files share the parent session', async () => {
	const dirC = await tempRoot();
	const h = 'b'.repeat(64);
	const owners = new Map([[h, { itemId: 'item01', model: 'm' }]]);
	await writeTranscript(
		join(dirC, 'p', 'sess.jsonl'),
		JSON.stringify({
			type: 'assistant',
			timestamp: '2026-01-02T11:30:00.000Z',
			cwd: `/x/attempts/${h}/worktree`,
			message: { id: 'o1', model: 'claude-sonnet-5-5', usage: { input_tokens: 7 } }
		}) + '\n'
	);
	await writeTranscript(
		join(dirC, 'p', 'sess', 'subagents', 'agent.jsonl'),
		claudeLine('o2', '2026-01-02T11:31:00.000Z', 3)
	);
	const r = await readQuotaTranscriptUsage({ claude: [dirC], codex: [], gemini: [] }, owners, at);
	const owned = r.day.consumers.find((c) => c.session === 'item01');
	const subagent = r.day.consumers.find((c) => c.session === sessionId('claude:sess'));
	expect(owned).toMatchObject({ session: 'item01', itemId: 'item01' });
	expect(subagent).toBeDefined();
	expect(r.day.consumers.map((c) => c.session).sort()).toEqual(
		['item01', sessionId('claude:sess')].sort()
	);
	record('owner-from-cwd-and-subagent', [
		{ name: 'owned consumer', input: { h }, output: owned },
		{ name: 'subagent consumer', input: { h }, output: subagent }
	]);
});

test('Only providers with a readable root are listed as sources', async () => {
	const tmp = await tempRoot();
	const emptyDir = join(tmp, 'empty');
	await mkdir(emptyDir, { recursive: true });
	const r = await readQuotaTranscriptUsage(
		{ claude: [join(tmp, 'missing')], codex: [emptyDir], gemini: [] },
		new Map(),
		at
	);
	expect(r.sources).toEqual(['codex']);
	expect(r.hour).toEqual({ models: [], consumers: [] });
	expect(r.day).toEqual({ models: [], consumers: [] });
	record('sources-missing-and-empty', [
		{ name: 'sources list', input: { at }, output: r.sources },
		{ name: 'day window', input: { at }, output: r.day }
	]);
});

test('A provider with an unreadable root or oversized transcript is dropped from sources but keeps parsed events', async () => {
	const tmp = await tempRoot();
	const notADir = join(tmp, 'file.txt');
	await writeFile(notADir, 'not a directory');
	const valid = join(tmp, 'valid');
	await writeTranscript(
		join(valid, 'p', 's.jsonl'),
		claudeLine('m1', '2026-01-02T11:30:00.000Z', 42)
	);
	const a = await readQuotaTranscriptUsage(
		{ ...emptyRoots, claude: [notADir, valid] },
		new Map(),
		at
	);
	expect(a.sources).toEqual([]);
	expect(a.day.models[0]?.tokens).toBe(42);

	const big = join(valid, 'p', 'big.jsonl');
	await writeFile(big, '');
	truncateSync(big, 256 * 1024 * 1024 + 1);
	utimesSync(big, at / 1000, at / 1000);
	const b = await readQuotaTranscriptUsage({ ...emptyRoots, claude: [valid] }, new Map(), at);
	expect(b.sources).not.toContain('claude');
	record('failed-source', [
		{ name: 'unreadable root sources', input: { at }, output: a.sources },
		{ name: 'oversized sources', input: { at }, output: b.sources }
	]);
});

test('Codex and Gemini transcripts are parsed with their own readers', async () => {
	const tmp = await tempRoot();
	const dirX = join(tmp, 'codex');
	const dirG = join(tmp, 'gemini');
	await writeTranscript(
		join(dirX, 'rollout-12345678-1234-1234-1234-123456789abc.jsonl'),
		[
			{ type: 'turn_context', payload: { model: 'gpt-6.2-sol' } },
			{
				type: 'event_msg',
				timestamp: '2026-01-02T11:59:00.000Z',
				payload: {
					type: 'token_count',
					info: { total_token_usage: { input_tokens: 10, output_tokens: 2 } }
				}
			}
		]
			.map((row) => JSON.stringify(row))
			.join('\n')
	);
	await writeTranscript(
		join(dirG, 'abc', '.system_generated', 'logs', 'transcript.jsonl'),
		JSON.stringify({
			type: 'PLANNER_RESPONSE',
			model: 'gemini-x',
			step_index: 1,
			created_at: '2026-01-02T11:59:00.000Z',
			input_tokens: 4
		})
	);
	const r = await readQuotaTranscriptUsage(
		{ claude: [], codex: [dirX], gemini: [dirG] },
		new Map(),
		at
	);
	const sessions = r.day.consumers.map((c) => c.session);
	expect(r.sources).toEqual(['codex', 'gemini']);
	expect(sessions).toEqual(
		expect.arrayContaining([
			sessionId('codex:12345678-1234-1234-1234-123456789abc'),
			sessionId('gemini:abc')
		])
	);
	expect(r.day.models.find((m) => m.model === 'Codex Sol')?.tokens).toBe(12);
	expect(r.day.models.find((m) => m.model === 'Gemini')?.tokens).toBe(4);
	record('codex-and-gemini', [
		{ name: 'sources', input: { at }, output: r.sources },
		{ name: 'day models', input: { at }, output: r.day.models }
	]);
});
