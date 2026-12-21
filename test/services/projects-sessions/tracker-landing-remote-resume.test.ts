import { expect, test, vi } from 'vitest';
import { runLandingCheck } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingCheck';
test('a disconnected unit command cannot resume or route over SSH', async () => {
	const head = 'a'.repeat(40),
		tree = 'b'.repeat(40),
		base = 'c'.repeat(40);
	const runner = {
		signal: new AbortController().signal,
		cancel: vi.fn(),
		command: async (_bin: string, args: string[]) =>
			args[0] === 'show'
				? JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
				: tree,
		tryCommand: vi.fn(async (bin: string) => ({
			ok: bin === 'git',
			stdout: '',
			disconnected: true,
			timedOut: false,
			reason: ' disconnected'
		}))
	};
	await expect(runLandingCheck(runner, { head, base, id: 'example' })).rejects.toThrow(
		'disconnected'
	);
	expect(runner.tryCommand.mock.calls.map(([bin]) => bin).filter((bin) => bin !== 'git')).toEqual([
		'bun'
	]);
	expect(runner.cancel).not.toHaveBeenCalled();
});
