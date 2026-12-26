import { appendFile, mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { quotaTranscriptFiles } from '../../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFiles';
import { readQuotaTranscriptUsage } from '../../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';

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

test('quota discovery counts new lines in old project folders and skips stale files', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quota-prune-'));
	const project = join(root, 'project');
	const resumed = join(project, 'session.jsonl');
	const stale = join(project, 'idle.jsonl');
	const now = Date.now();
	const old = new Date(now - 48 * hour);
	const row = (timestamp: Date, id: string) =>
		JSON.stringify({
			type: 'assistant',
			timestamp,
			message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 15, output_tokens: 10 } }
		}) + '\n';
	try {
		await mkdir(project);
		await writeFile(resumed, row(old, 'old'));
		await writeFile(stale, row(old, 'idle'));
		await utimes(resumed, old, old);
		await utimes(stale, old, old);
		await utimes(project, old, old);
		await appendFile(resumed, row(new Date(now - 1000), 'fresh'));

		expect(await quotaTranscriptFiles(root, 0, undefined, now - 24 * hour)).toEqual([resumed]);
		const roots = { claude: [root], codex: [], gemini: [] };
		const usage = await readQuotaTranscriptUsage(roots, new Map(), now);
		expect(usage.day.models.map((model) => model.tokens)).toEqual([25]);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
