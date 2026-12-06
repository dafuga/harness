import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedGeminiUsage } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiUsage';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { attemptKey } from '../../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { withTempRepo } from '../../support/temporary';

/** The NUC service user keeps attempts under tracker/managed, the Macs under tracker-native/attempts. */
test.each(['tracker-native/attempts', 'tracker/managed'])(
	'a Gemini run whose brief is under %s records its agy token counts',
	(folder) =>
		withTempRepo(async ({ root }) => {
			const startedAt = Date.now() - 5_000;
			const base = { node: 'dcnuc3', item_id: 'gemini0004', id: 4, queued_at: startedAt };
			const fields = { ...base, attempt: 1, cli: 'gemini', started_at: startedAt };
			const token = trackerManagedToken(base.node, attemptKey(fields as TrackerRunReceipt));
			const logs = join(root, 'brain', 'conversation', '.system_generated', 'logs');
			mkdirSync(logs, { recursive: true });
			const rows = [
				{
					type: 'USER_INPUT',
					created_at: new Date(startedAt).toISOString(),
					content: `Read your brief at /home/x/.local/state/${folder}/${token}/brief.md`
				},
				{ type: 'PLANNER_RESPONSE', input_tokens: 90, cache_read_tokens: 40, output_tokens: 7 }
			];
			writeFileSync(
				join(logs, 'transcript.jsonl'),
				rows.map((row) => JSON.stringify(row)).join('\n')
			);
			const read = trackerManagedGeminiUsage(join(root, 'brain'));
			await expect(
				read({ ...fields, session_id: token } as TrackerRunReceipt, new AbortController().signal)
			).resolves.toEqual({
				input_tokens: 90,
				cache_read_tokens: 40,
				cache_write_tokens: 0,
				output_tokens: 7
			});
		})
);
