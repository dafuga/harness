import { execFile } from 'node:child_process';
import { appendFile, mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { quotaTranscriptFiles } from '../../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFiles';
import { expect, test, vi } from 'vitest';
import {
	createQuotaTranscriptCache,
	readQuotaTranscriptUsage
} from '../../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';
import { trackerQuotaUsage } from '../../../src/utils/projects-sessions/trackerQuotaUsage';
import { trackerQuotaUsageSchema } from '../../../src/utils/projects-sessions/trackerQuotaUsageSchema';

vi.mock('node:fs/promises', async (original) => ({
	...(await original<object>())
}));
const now = Date.parse('2026-11-29T18:00:00Z');
const hour = 3_600_000;
const attempt = 'a'.repeat(64);
const itemId = 'c0nxdqvtqw';
const stamp = (hoursAgo: number) => new Date(now - hoursAgo * hour).toISOString();

test('trackerQuotaUsage uses rolling windows, final message usage and price weights', () => {
	const base = {
		id: 'claude:message-1',
		session: 'session1',
		model: 'claude-opus-5-5',
		tokens: { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }
	};
	const report = trackerQuotaUsage(
		[
			{ ...base, at: now - hour - 1 },
			{ ...base, at: now - hour + 1, tokens: { ...base.tokens, output: 1_000_000 } },
			{ ...base, id: 'hour-boundary', at: now - hour, itemId },
			{ ...base, id: 'day-boundary', at: now - 24 * hour },
			{ ...base, id: 'future', at: now + 1 }
		],
		now
	);
	expect(report.hour.models).toEqual([
		{ model: 'Claude Opus', weight: 24, tokens: 2_000_000, unpricedTokens: 0 }
	]);
	expect(report.day.models).toEqual([
		{ model: 'Claude Opus', weight: 28, tokens: 3_000_000, unpricedTokens: 0 }
	]);
	expect(report.day.consumers.map(({ itemId }) => itemId)).toEqual([undefined, itemId]);
});

test('reads numeric usage from Claude subagents, Codex rollouts and Gemini transcripts', async () => {
	const root = await mkdtemp(join(tmpdir(), 'tracker-quota-'));
	try {
		const project = join(root, 'claude', `-home-tracker-attempts-${attempt}-worktree`);
		await fixture(join(project, 'session.jsonl'), [claude(1, 2), claude(1, 20)]);
		await fixture(join(project, 'session', 'subagents', 'agent.jsonl'), [claude(2, 5)]);
		const cwd = `/home/tracker/.local/state/tracker/managed/${attempt}/worktree`;
		await fixture(join(root, 'codex', '2026', '11', '29', 'rollout.jsonl'), [
			{ type: 'session_meta', payload: { cwd } },
			codex('gpt-6.2-sol', 2),
			codexTokens(100, 10, 2),
			codexTokens(100, 10, 1.5),
			codex('gpt-6.1-terra', 0.5),
			codexTokens(125, 12, 0.5),
			{ type: 'session_meta', payload: { cwd } },
			codexTokens(150, 15, 0.25)
		]);
		await fixture(join(root, 'gemini', 'project', 'chats', 'session.jsonl'), [
			{
				type: 'gemini',
				id: 'one',
				timestamp: stamp(0.5),
				model: 'gemini-3.1-pro-preview',
				tokens: { input: 100, output: 10, cached: 25, thoughts: 5 }
			}
		]);
		const roots = {
			claude: [join(root, 'claude')],
			codex: [join(root, 'codex')],
			gemini: [join(root, 'gemini')]
		};
		const owners: [string, { itemId: string; model: string }][] = [
			[attempt, { itemId, model: 'gpt-6.2-sol' }]
		];
		const reading = await readQuotaTranscriptUsage(roots, new Map(owners), now);
		expect(await releaseRuntimeReading({ roots, owners, at: now })).toEqual(reading);
		expect(trackerQuotaUsageSchema.safeParse(reading).success).toBe(true);
		expect(reading.sources).toEqual(['claude', 'codex', 'gemini']);
		expect(
			Object.fromEntries(reading.hour.models.map(({ model, tokens }) => [model, tokens]))
		).toEqual({
			'Claude Opus': 55,
			'Codex Sol': 165,
			'Codex Terra': 27,
			Gemini: 115
		});
		expect(reading.day.models.find(({ model }) => model === 'Codex Sol')?.tokens).toBe(275);
		expect(reading.day.consumers.find((row) => row.itemId === itemId)?.tokens).toBe(357);
		expect(JSON.stringify(reading)).not.toMatch(/private|secret-marker|rollout|messageId/);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

async function releaseRuntimeReading(input: object) {
	const probe = 'test/support/trackerQuotaBunProbe.ts';
	const { stdout } = await promisify(execFile)('bun', [probe, JSON.stringify(input)]);
	return JSON.parse(stdout);
}

function claude(id: number, output: number) {
	return {
		type: 'assistant',
		timestamp: stamp(0.5),
		message: {
			id: String(id),
			model: 'claude-opus-5-5',
			content: 'secret-marker',
			usage: { input_tokens: 15, output_tokens: output }
		}
	};
}

function codex(model: string, hoursAgo: number) {
	return { type: 'turn_context', timestamp: stamp(hoursAgo), payload: { model } };
}

function codexTokens(input: number, output: number, hoursAgo: number) {
	return {
		type: 'event_msg',
		timestamp: stamp(hoursAgo),
		payload: {
			type: 'token_count',
			info: { total_token_usage: { input_tokens: input, output_tokens: output } }
		}
	};
}

async function fixture(path: string, rows: object[]) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, rows.map((value) => JSON.stringify(value)).join('\n'));
}

test('wide quota roots leave room for lease and local journal I/O', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-wide-'));
	const fs = await import('node:fs/promises');
	let peak = 0;
	let pending = 0;
	const read = fs.readdir;
	const spy = vi.spyOn(fs, 'readdir').mockImplementation(async (path, options) => {
		peak = Math.max(peak, ++pending);
		try {
			return await read(path, options);
		} finally {
			pending--;
		}
	});
	try {
		for (let i = 0; i < 40; i++) {
			const dir = join(root, String(i), 'nested');
			await mkdir(dir, { recursive: true });
			await writeFile(join(dir, 'sample.jsonl'), '');
		}
		expect(await quotaTranscriptFiles(root)).toHaveLength(40);
		expect(peak).toBeGreaterThan(0);
		expect(peak).toBeLessThanOrEqual(8);
	} finally {
		spy.mockRestore();
		await rm(root, { recursive: true, force: true });
	}
});

test('a lost lease stops quota discovery before entering any child directory', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-lease-'));
	const fs = await import('node:fs/promises');
	const read = fs.readdir;
	const lease = new AbortController();
	const lost = new Error('lease expired');
	const spy = vi.spyOn(fs, 'readdir').mockImplementationOnce(async (path, options) => {
		const entries = await read(path, options);
		lease.abort(lost);
		return entries;
	});
	try {
		await mkdir(join(root, 'child'));
		const roots = { claude: [root], codex: [], gemini: [root] };
		await expect(readQuotaTranscriptUsage(roots, new Map(), now, lease.signal)).rejects.toBe(lost);
		expect(spy).toHaveBeenCalledTimes(1);
	} finally {
		spy.mockRestore();
		await rm(root, { recursive: true, force: true });
	}
});

test('incremental quota cache reads only new bytes, skips unchanged files, and prunes past date dirs', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-incremental-'));
	const fs = await import('node:fs/promises');
	const claudeFile = join(root, 'claude', 'proj', 'session.jsonl');
	const codexFile = join(root, 'codex', '2026', '11', '29', 'rollout.jsonl');
	const oldCodexDir = join(root, 'codex', '2026', '11', '20');
	const oldCodexFile = join(oldCodexDir, 'old.jsonl');
	try {
		await fixture(claudeFile, [claude(1, 10)]);
		await fixture(codexFile, [codex('gpt-6.2-sol', 1), codexTokens(100, 10, 1)]);
		await fixture(oldCodexFile, [codex('gpt-6.2-sol', 48), codexTokens(50, 5, 48)]);
		const oldTime = new Date(now - 9 * 24 * hour);
		await utimes(oldCodexFile, oldTime, oldTime);

		const roots = { claude: [join(root, 'claude')], codex: [join(root, 'codex')], gemini: [] };
		const cache = createQuotaTranscriptCache();

		// Spy on open() and readdir() to prove bounded reads deterministically (no clock).
		const opened: string[] = [];
		const readOffsets: Array<{ path: string; position: number | null | undefined }> = [];
		const realOpen = fs.open;
		const openSpy = vi.spyOn(fs, 'open').mockImplementation(async (path, flags, mode) => {
			const handle = await realOpen(path, flags, mode);
			opened.push(String(path));
			const realRead = handle.read.bind(handle);
			handle.read = (async (buf: any, offset?: any, length?: any, position?: any) => {
				readOffsets.push({ path: String(path), position });
				return realRead(buf, offset, length, position);
			}) as typeof handle.read;
			return handle;
		});
		const dirsRead: string[] = [];
		const realReaddir = fs.readdir;
		const readdirSpy = vi.spyOn(fs, 'readdir').mockImplementation(async (path, options) => {
			dirsRead.push(String(path));
			return realReaddir(path, options as any);
		});

		try {
			// Scan 1: reads active Claude & Codex files, skips past date dir 2026/11/20.
			const first = await readQuotaTranscriptUsage(roots, new Map(), now, undefined, cache);
			expect(first.day.models.find((m) => m.model === 'Claude Opus')?.tokens).toBe(25);
			expect(first.day.models.find((m) => m.model === 'Codex Sol')?.tokens).toBe(110);
			expect(dirsRead).not.toContain(oldCodexDir);
			expect(opened).not.toContain(oldCodexFile);

			// Scan 2: unchanged files -> zero open() calls and identical counts.
			opened.length = 0;
			readOffsets.length = 0;
			const second = await readQuotaTranscriptUsage(roots, new Map(), now, undefined, cache);
			expect(opened).toEqual([]);
			expect(second).toEqual(first);

			// Scan 3: append 1 line to each -> opens only appended files and reads from prior offset > 0.
			await appendFile(claudeFile, `\n${JSON.stringify(claude(2, 30))}`);
			await appendFile(codexFile, `\n${JSON.stringify(codexTokens(140, 20, 0.5))}`);
			const third = await readQuotaTranscriptUsage(roots, new Map(), now, undefined, cache);
			expect(opened.sort()).toEqual([claudeFile, codexFile].sort());
			expect(
				readOffsets.every((entry) => typeof entry.position === 'number' && entry.position > 0)
			).toBe(true);
			expect(third.day.models.find((m) => m.model === 'Claude Opus')?.tokens).toBe(70);
			expect(third.day.models.find((m) => m.model === 'Codex Sol')?.tokens).toBe(160);
		} finally {
			openSpy.mockRestore();
			readdirSpy.mockRestore();
		}
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
