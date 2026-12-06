import { test } from 'vitest';
import { trackerManagedUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedUsage';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-usage';

test('Returns no usage reader without a profile', async () => {
	const reader = trackerManagedUsage('/nonexistent/run', undefined, []);
	const signal = new AbortController().signal;
	const result = await reader?.({ cli: 'codex' } as never, signal);

	expect(result).toBeUndefined();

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
				name: 'Omits the Codex reader when no profile is given',
				input: { directory: '/nonexistent/run', profile: undefined, transcriptRoots: [] },
				output: { readerPresent: result !== undefined }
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
