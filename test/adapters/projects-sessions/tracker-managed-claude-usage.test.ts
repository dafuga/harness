import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { trackerManagedClaudeUsage } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { attemptKey } from '../../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerClaudeSessionId } from '../../../src/utils/projects-sessions/trackerClaudeSessionId';
import { withTempDir } from '../../support/temporary';

const probe = 'test/support/trackerManagedClaudeUsageBunProbe.ts';

test('managed Claude usage reads main and subagent transcripts under Bun', async () => {
	await withTempDir('hnt-managed-claude-usage-', async (projects) => {
		const baseRun = {
			id: 42,
			item_id: '84r11v60s9',
			node: 'daniel-primary-mbp',
			cli: 'claude',
			model: 'claude-sonnet-5-5',
			attempt: 1,
			started_at: '2026-11-30T12:00:00.000Z'
		};
		const attempt = trackerManagedToken(baseRun.node, attemptKey(baseRun as never));
		const session = trackerClaudeSessionId(attempt);
		if (!session) throw new Error('expected a Claude session id for attempt');
		const run = { ...baseRun, session_id: attempt };

		const projectDir = join(projects, `-Users-test-attempts-${attempt}-worktree`);
		await fixture(join(projectDir, `${session}.jsonl`), [
			{ type: 'user', message: { content: 'secret-prompt' } },
			usageRow('msg-1', 100, 25),
			usageRow('msg-1', 100, 40)
		]);
		await fixture(join(projectDir, session, 'subagents', 'agent-1.jsonl'), [
			usageRow('msg-2', 30, 15)
		]);

		const { stdout } = await promisify(execFile)('bun', [probe, JSON.stringify({ projects, run })]);
		const reading = JSON.parse(stdout);
		expect(reading).toEqual({
			input_tokens: 130,
			output_tokens: 55,
			cache_read_tokens: 0,
			cache_write_tokens: 0,
			cost_usd: 0.00081
		});

		const readUsage = trackerManagedClaudeUsage(projects);
		expect(await readUsage(run as never, AbortSignal.timeout(5_000))).toEqual(reading);
	});
});

function usageRow(id: string, input: number, output: number) {
	return {
		type: 'assistant',
		message: {
			id,
			model: 'claude-sonnet-5-5',
			content: 'secret-reply',
			usage: { input_tokens: input, output_tokens: output }
		}
	};
}

async function fixture(path: string, rows: object[]) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, rows.map((row) => JSON.stringify(row)).join('\n'));
}
