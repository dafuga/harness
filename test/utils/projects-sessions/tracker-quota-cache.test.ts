import { appendFile, mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test, vi } from 'vitest';
import {
	createQuotaTranscriptCache,
	readQuotaTranscriptUsage
} from '../../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';

vi.mock('node:fs/promises', async (original) => ({
	...(await original<object>())
}));

const now = Date.parse('2026-11-29T18:00:00Z');
const hour = 3_600_000;
const stamp = (hoursAgo: number) => new Date(now - hoursAgo * hour).toISOString();

const claudeRow = (id: number, output: number) => ({
	type: 'assistant',
	timestamp: stamp(0.5),
	message: {
		id: String(id),
		model: 'claude-opus-5-5',
		usage: { input_tokens: 15, output_tokens: output }
	}
});

const codexModel = (model: string, hoursAgo: number) => ({
	type: 'turn_context',
	timestamp: stamp(hoursAgo),
	payload: { model }
});

const codexTokens = (input: number, output: number, hoursAgo: number) => ({
	type: 'event_msg',
	timestamp: stamp(hoursAgo),
	payload: {
		type: 'token_count',
		info: { total_token_usage: { input_tokens: input, output_tokens: output } }
	}
});

async function writeRows(path: string, rows: object[]) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, rows.map((value) => JSON.stringify(value)).join('\n'));
}

async function spyFsReads() {
	const fs = await import('node:fs/promises');
	const opened: string[] = [];
	const positions: Array<number | null | undefined> = [];
	const dirsRead: string[] = [];
	const realOpen = fs.open;
	const openSpy = vi.spyOn(fs, 'open').mockImplementation(async (path, flags, mode) => {
		const handle = await realOpen(path, flags, mode);
		opened.push(String(path));
		const realRead = handle.read.bind(handle);
		handle.read = (...args: Parameters<FileHandle['read']>) => {
			positions.push(typeof args[3] === 'number' ? args[3] : null);
			return realRead(...args);
		};
		return handle;
	});
	const realReaddir = fs.readdir;
	const readdirSpy = vi.spyOn(fs, 'readdir').mockImplementation(async (path, options) => {
		dirsRead.push(String(path));
		return realReaddir(path, options);
	});
	return {
		opened,
		positions,
		dirsRead,
		restore: () => {
			openSpy.mockRestore();
			readdirSpy.mockRestore();
		}
	};
}

test('incremental quota cache reads only new bytes, skips unchanged files, and prunes past date dirs', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-incremental-'));
	const claudeFile = join(root, 'claude', 'proj', 'session.jsonl');
	const codexFile = join(root, 'codex', '2026', '11', '29', 'rollout.jsonl');
	const oldCodexDir = join(root, 'codex', '2026', '11', '20');
	const oldCodexFile = join(oldCodexDir, 'old.jsonl');
	const spy = await spyFsReads();
	try {
		await writeRows(claudeFile, [claudeRow(1, 10)]);
		await writeRows(codexFile, [codexModel('gpt-6.2-sol', 1), codexTokens(100, 10, 1)]);
		await writeRows(oldCodexFile, [codexModel('gpt-6.2-sol', 48), codexTokens(50, 5, 48)]);
		await utimes(oldCodexFile, new Date(now - 9 * 24 * hour), new Date(now - 9 * 24 * hour));

		const roots = { claude: [join(root, 'claude')], codex: [join(root, 'codex')], gemini: [] };
		const cache = createQuotaTranscriptCache();

		const first = await readQuotaTranscriptUsage(roots, new Map(), now, { cache });
		expect(first.day.models.find((m) => m.model === 'Claude Opus')?.tokens).toBe(25);
		expect(first.day.models.find((m) => m.model === 'Codex Sol')?.tokens).toBe(110);
		expect(spy.dirsRead).not.toContain(oldCodexDir);
		expect(spy.opened).not.toContain(oldCodexFile);

		spy.opened.length = 0;
		spy.positions.length = 0;
		const second = await readQuotaTranscriptUsage(roots, new Map(), now, { cache });
		expect(spy.opened).toEqual([]);
		expect(second).toEqual(first);

		await appendFile(claudeFile, `\n${JSON.stringify(claudeRow(2, 30))}`);
		await appendFile(codexFile, `\n${JSON.stringify(codexTokens(140, 20, 0.5))}`);
		const third = await readQuotaTranscriptUsage(roots, new Map(), now, { cache });
		expect(spy.opened.sort()).toEqual([claudeFile, codexFile].sort());
		expect(spy.positions.every((pos) => typeof pos === 'number' && pos > 0)).toBe(true);
		expect(third.day.models.find((m) => m.model === 'Claude Opus')?.tokens).toBe(70);
		expect(third.day.models.find((m) => m.model === 'Codex Sol')?.tokens).toBe(160);
	} finally {
		spy.restore();
		await rm(root, { recursive: true, force: true });
	}
});
