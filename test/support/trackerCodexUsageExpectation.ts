import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { trackerManagedHostLauncher } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { dispatchRunRows } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
export async function verifyLinuxUsage(
	root: string,
	config: Parameters<typeof trackerManagedHostLauncher>[0],
	database: DatabaseSync,
	missing: boolean
) {
	const [run] = dispatchRunRows(database, 'daniel-primary-mbp', 'abc123def4');
	const host = trackerManagedHostLauncher(config, {
		platform: 'linux',
		client: { node: run.node, role: 'spoke', apiPort: 12345 },
		transcriptRoots: [join(root, 'tracker-test-codex-transcripts')]
	});
	const result = await host.readUsage!(run, new AbortController().signal);
	if (missing) expect(result).toBeUndefined();
	else
		expect(result).toMatchObject({
			input_tokens: 95,
			output_tokens: 10,
			cache_read_tokens: 25,
			cache_write_tokens: 0
		});
}
export function expectedTokenUsage(missing: boolean) {
	if (!missing)
		return {
			input_tokens: 95,
			output_tokens: 10,
			cache_read_tokens: 25,
			cache_write_tokens: 0,
			credits_balance: '12.50'
		};
	return {
		credits_balance: null,
		input_tokens: null,
		output_tokens: null,
		cache_read_tokens: null,
		cache_write_tokens: null
	};
}
