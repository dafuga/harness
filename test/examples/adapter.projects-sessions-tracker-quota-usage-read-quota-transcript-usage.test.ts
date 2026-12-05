import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readQuotaTranscriptUsage } from '../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';

const at = Date.parse('2026-01-02T12:00:00.000Z');
const iso = new Date(at).toISOString();
const unitId = 'adapter.projects-sessions-tracker-quota-usage-read-quota-transcript-usage';

function claudeLine(id: string, ts: string, n: number, cwd?: string) {
	const row = {
		...(cwd ? { cwd } : {}),
		type: 'assistant',
		timestamp: ts,
		message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: n } }
	};
	return `${JSON.stringify(row)}\n`;
}

function writeTranscript(path: string, lines: string) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, lines);
	utimesSync(path, at / 1000, at / 1000);
}

function sessionOf(provider: string, id: string) {
	return createHash('sha256').update(`${provider}:${id}`).digest('hex').slice(0, 24);
}

async function withTempDir<T>(run: (tmp: string) => Promise<T>): Promise<T> {
	const tmp = mkdtempSync(join(tmpdir(), 'quota-usage-example-'));
	try {
		return await run(tmp);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId,
			symbol: 'readQuotaTranscriptUsage',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('claude transcript is summarized into hour and day windows', async () => {
	await withTempDir(async (tmp) => {
		const dirC = join(tmp, 'claude');
		writeTranscript(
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
			{ session: sessionOf('claude', 's'), tokens: 1000000, weight: 2, unpricedTokens: 0 }
		]);
		expect(r.day.models[0].tokens).toBe(1000005);
		record('claude-reading', [
			{
				name: 'claude transcript summarized into hour and day windows',
				input: { transcripts: ['claude/p/s.jsonl'], at: iso },
				output: r
			}
		]);
	});
});

test('usage is attributed to the owning item and subagents share the parent session', async () => {
	await withTempDir(async (tmp) => {
		const dirC = join(tmp, 'claude');
		const h = 'b'.repeat(64);
		const owners = new Map([[h, { itemId: 'item01', model: 'm' }]]);
		writeTranscript(
			join(dirC, 'p', 'sess.jsonl'),
			claudeLine('o1', '2026-01-02T11:30:00.000Z', 7, `/x/attempts/${h}/worktree`)
		);
		writeTranscript(
			join(dirC, 'p', 'sess', 'subagents', 'agent.jsonl'),
			claudeLine('a1', '2026-01-02T11:31:00.000Z', 3)
		);
		const r = await readQuotaTranscriptUsage({ claude: [dirC], codex: [], gemini: [] }, owners, at);
		expect(r.day.consumers).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ session: 'item01', itemId: 'item01', tokens: 7 }),
				expect.objectContaining({ session: sessionOf('claude', 'sess'), tokens: 3 })
			])
		);
		record('owner-from-cwd-and-subagent', [
			{
				name: 'owned row is attributed to its item and subagent shares parent session',
				input: {
					owners: [{ attempt: h, itemId: 'item01' }],
					transcripts: ['claude/p/sess.jsonl', 'claude/p/sess/subagents/agent.jsonl'],
					at: iso
				},
				output: r
			}
		]);
	});
});

test('only providers with a readable root are listed as sources', async () => {
	await withTempDir(async (tmp) => {
		const emptyDir = join(tmp, 'codex-empty');
		mkdirSync(emptyDir);
		const roots = { claude: [join(tmp, 'missing')], codex: [emptyDir], gemini: [] };
		const r = await readQuotaTranscriptUsage(roots, new Map(), at);
		expect(r.sources).toEqual(['codex']);
		expect(r.hour).toEqual({ models: [], consumers: [] });
		expect(r.day).toEqual({ models: [], consumers: [] });
		record('sources-missing-and-empty', [
			{
				name: 'missing claude root is omitted and empty codex root is listed',
				input: { roots: { claude: 'missing', codex: 'empty', gemini: [] } },
				output: r
			}
		]);
	});
});

async function readUnreadableRoot(tmp: string) {
	const notADir = join(tmp, 'plain-file');
	writeFileSync(notADir, 'not a directory');
	const validDir = join(tmp, 'claude-valid');
	writeTranscript(
		join(validDir, 'p', 'valid.jsonl'),
		claudeLine('v1', '2026-01-02T11:30:00.000Z', 11)
	);
	return readQuotaTranscriptUsage(
		{ claude: [notADir, validDir], codex: [], gemini: [] },
		new Map(),
		at
	);
}

async function readOversizedRoot(tmp: string) {
	const bigDir = join(tmp, 'claude-big');
	writeTranscript(
		join(bigDir, 'p', 'valid.jsonl'),
		claudeLine('v2', '2026-01-02T11:30:00.000Z', 13)
	);
	const bigPath = join(bigDir, 'p', 'big.jsonl');
	writeFileSync(bigPath, '');
	truncateSync(bigPath, 256 * 1024 * 1024 + 1);
	utimesSync(bigPath, at / 1000, at / 1000);
	return readQuotaTranscriptUsage({ claude: [bigDir], codex: [], gemini: [] }, new Map(), at);
}

test('a failed source is dropped from sources but keeps parsed events', async () => {
	await withTempDir(async (tmp) => {
		const a = await readUnreadableRoot(tmp);
		expect(a.sources).toEqual([]);
		expect(a.day.models[0].tokens).toBe(11);
		const b = await readOversizedRoot(tmp);
		expect(b.sources).not.toContain('claude');
		expect(b.day.models[0].tokens).toBe(13);
		record('failed-source', [
			{
				name: 'unreadable claude root is dropped from sources yet valid root tokens remain',
				input: { roots: { claude: ['regular-file', 'valid-root'] }, at: iso },
				output: a
			},
			{
				name: 'oversized claude transcript drops claude from sources',
				input: { roots: { claude: ['valid-root-with-oversized-big.jsonl'] }, at: iso },
				output: b
			}
		]);
	});
});

test('codex and gemini transcripts are parsed with their own readers', async () => {
	await withTempDir(async (tmp) => {
		const codexId = '12345678-1234-1234-1234-123456789abc';
		const codexLines =
			`${JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6.2-sol' } })}\n` +
			`${JSON.stringify({
				type: 'event_msg',
				timestamp: '2026-01-02T11:59:00.000Z',
				payload: {
					type: 'token_count',
					info: { total_token_usage: { input_tokens: 10, output_tokens: 2 } }
				}
			})}\n`;
		writeTranscript(join(tmp, 'codex', `rollout-${codexId}.jsonl`), codexLines);
		const geminiLine = `${JSON.stringify({
			type: 'PLANNER_RESPONSE',
			model: 'gemini-x',
			step_index: 1,
			created_at: '2026-01-02T11:59:00.000Z',
			input_tokens: 4
		})}\n`;
		writeTranscript(
			join(tmp, 'gemini', 'abc', '.system_generated', 'logs', 'transcript.jsonl'),
			geminiLine
		);
		const roots = { claude: [], codex: [join(tmp, 'codex')], gemini: [join(tmp, 'gemini')] };
		const r = await readQuotaTranscriptUsage(roots, new Map(), at);
		const sessions = r.day.consumers.map((consumer) => consumer.session).sort();
		expect(r.sources).toEqual(['codex', 'gemini']);
		expect(sessions).toEqual([sessionOf('codex', codexId), sessionOf('gemini', 'abc')].sort());
		const tokensOf = (model: string) => r.day.models.find((row) => row.model === model)?.tokens;
		expect(tokensOf('Codex Sol')).toBe(12);
		expect(tokensOf('Gemini')).toBe(4);
		record('codex-and-gemini', [
			{
				name: 'codex and gemini transcripts are summarized by their own readers',
				input: {
					transcripts: [
						`codex/rollout-${codexId}.jsonl`,
						'gemini/abc/.system_generated/logs/transcript.jsonl'
					],
					at: iso
				},
				output: r
			}
		]);
	});
});
