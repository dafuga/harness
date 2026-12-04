import { test } from 'vitest';
import { trackerManagedUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedUsage';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import type { TrackerRunReceipt } from '../../src/services/agents-providers/tracker-dispatcher-service/runReceipt.types';

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-usage';

test('Returns no Codex usage without a profile', async () => {
	// Claude and Gemini usage need no profile, so a reader is always returned;
	// a Codex run without a profile has no rollout to read and yields nothing.
	const reader = trackerManagedUsage('/nonexistent/run', undefined, []);
	const codexRun = { cli: 'codex', node: 'n', started_at: 1 } as TrackerRunReceipt;
	const usage = await reader?.(codexRun, new AbortController().signal);

	expect(typeof reader).toBe('function');
	expect(usage).toBeUndefined();

	recordExampleCases(
		{
			unitId,
			symbol: 'trackerManagedUsage',
			state: 'returns-undefined-without-codex-profile',
			evidence: 'examples-cases',
			file: 'returns-undefined-without-codex-profile.json'
		},
		[
			{
				name: 'Reads no Codex usage when no profile is given',
				input: { directory: '/nonexistent/run', profile: undefined, transcriptRoots: [] },
				output: { readerType: typeof reader, codexUsage: usage ?? null }
			}
		]
	);
});

test('Returns a usage reader when a profile is given', () => {
	// The returned reader is not invoked: invoking it would read transcript files.
	const result = trackerManagedUsage('/nonexistent/run', '/nonexistent/profile', []);

	expect(typeof result).toBe('function');

	recordExampleCases(
		{
			unitId,
			symbol: 'trackerManagedUsage',
			state: 'returns-reader-function-with-profile',
			evidence: 'examples-cases',
			file: 'returns-reader-function-with-profile.json'
		},
		[
			{
				name: 'Selects a reader function when a profile is given',
				input: {
					directory: '/nonexistent/run',
					profile: '/nonexistent/profile',
					transcriptRoots: []
				},
				output: { type: typeof result }
			}
		]
	);
});
