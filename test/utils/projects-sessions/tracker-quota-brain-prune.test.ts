import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { quotaTranscriptFiles } from '../../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFiles';

vi.mock('node:fs/promises', async (original) => ({
	...(await original<object>())
}));

const hour = 3_600_000;

test('Gemini brain roots read fixed transcript.jsonl paths without recursing into subdirectories', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-brain-'));
	const brain = join(root, 'brain');
	const fs = await import('node:fs/promises');
	const current = Date.now();
	const cutoff = current - 24 * hour;
	const oldDate = new Date(current - 48 * hour);
	const spy = vi.spyOn(fs, 'readdir');
	try {
		const fresh = join(brain, 'conv-fresh', '.system_generated', 'logs', 'transcript.jsonl');
		const stale = join(brain, 'conv-stale', '.system_generated', 'logs', 'transcript.jsonl');
		const resumed = join(brain, 'conv-resumed', '.system_generated', 'logs', 'transcript.jsonl');
		await mkdir(join(brain, 'conv-fresh', '.system_generated', 'steps', '1'), { recursive: true });
		await mkdir(join(brain, 'conv-fresh', '.system_generated', 'logs'), { recursive: true });
		await mkdir(join(brain, 'conv-stale', '.system_generated', 'logs'), { recursive: true });
		await mkdir(join(brain, 'conv-stale', 'scratch', 'nested'), { recursive: true });
		await mkdir(join(brain, 'conv-resumed', '.system_generated', 'logs'), { recursive: true });
		await writeFile(fresh, '{}\n');
		await writeFile(stale, '{}\n');
		await writeFile(resumed, '{}\n');
		await utimes(stale, oldDate, oldDate);
		await utimes(join(brain, 'conv-resumed'), oldDate, oldDate);

		const found = await quotaTranscriptFiles(brain, 0, undefined, cutoff);
		expect(found.sort()).toEqual([fresh, resumed].sort());
		expect(spy).toHaveBeenCalledTimes(1);
	} finally {
		spy.mockRestore();
		await rm(root, { recursive: true, force: true });
	}
});

test('quota discovery prunes stale non-date project directories without listing them', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-prune-'));
	const fs = await import('node:fs/promises');
	const current = Date.now();
	const cutoff = current - 24 * hour;
	const oldDate = new Date(current - 48 * hour);
	const spy = vi.spyOn(fs, 'readdir');
	try {
		const staleDir = join(root, 'claude', 'stale-project');
		const freshDir = join(root, 'claude', 'fresh-project');
		await mkdir(join(staleDir, 'subagents'), { recursive: true });
		await mkdir(freshDir, { recursive: true });
		await writeFile(join(staleDir, 'old.jsonl'), '{}\n');
		await writeFile(join(freshDir, 'new.jsonl'), '{}\n');
		await utimes(join(staleDir, 'old.jsonl'), oldDate, oldDate);
		await utimes(staleDir, oldDate, oldDate);

		const found = await quotaTranscriptFiles(join(root, 'claude'), 0, undefined, cutoff);
		expect(found).toEqual([join(freshDir, 'new.jsonl')]);
		const listed = spy.mock.calls.map(([p]) => String(p));
		expect(listed).not.toContain(staleDir);
	} finally {
		spy.mockRestore();
		await rm(root, { recursive: true, force: true });
	}
});
