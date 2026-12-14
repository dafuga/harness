import { test } from 'vitest';
import { trackerManagedUsage } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedUsage';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-usage';

test('Provides a usage reader without a Codex profile', () => {
	const result = trackerManagedUsage('/nonexistent/run', undefined, []);

	expect(typeof result).toBe('function');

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
				name: 'Keeps the native usage reader available without a Codex profile',
				input: { directory: '/nonexistent/run', profile: undefined, transcriptRoots: [] },
				output: { type: typeof result }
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
