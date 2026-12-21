import { expect, test } from 'vitest';
import { runLandingCheck } from '../src/commands/projects-sessions/tracker-command/trackerLandingCheck';
import { describeCheckFailure } from '../src/commands/projects-sessions/tracker-command/trackerLandingFailure';

test('describeCheckFailure appends JSON receipt detail from stdout without losing stderr reason', () => {
	const detail = 'fixture gate rejected the candidate';
	expect(
		describeCheckFailure({
			stdout: JSON.stringify({ schemaVersion: 1, status: 'failed', detail }),
			reason: ' (exit 1)'
		})
	).toBe(' (exit 1): fixture gate rejected the candidate');
	expect(
		describeCheckFailure({
			stdout: 'noise\n' + JSON.stringify({ status: 'failed', detail }) + '\n',
			reason: ' (exit 1)'
		})
	).toBe(' (exit 1): fixture gate rejected the candidate');
	expect(describeCheckFailure({ stdout: 'not json', reason: ' (exit 1)' })).toBe(' (exit 1)');
});

test('runLandingCheck surfaces stdout receipt detail when local shared check fails', async () => {
	const sha = '3'.repeat(40);
	const failed = JSON.stringify({
		schemaVersion: 1,
		status: 'failed',
		detail: 'fixture gate rejected the candidate'
	});
	const runner = {
		signal: new AbortController().signal,
		command: async (_bin: string, args: string[]) =>
			args[0] === 'show'
				? JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
				: '5'.repeat(40),
		tryCommand: async (bin: string) =>
			bin === 'git'
				? { ok: true as const, stdout: '' }
				: {
						ok: false as const,
						stdout: failed,
						reason: ' (exit 1)',
						timedOut: false,
						disconnected: false
					},
		cancel: async () => {}
	};
	await expect(
		runLandingCheck(runner, { id: 'k0wzfz', head: sha, base: '1'.repeat(40) })
	).rejects.toThrow(
		'Landing command failed: harness test units (exit 1): fixture gate rejected the candidate'
	);
});
