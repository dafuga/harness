import { expect, test, vi } from 'vitest';
import { runLandingCheck } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingCheck';
const head = 'a'.repeat(40),
	tree = 'b'.repeat(40),
	base = 'c'.repeat(40);
const target = { head, base, id: 'example' };
const valid = {
	head,
	tree,
	passed: true,
	trial: false,
	cached: 0,
	total: 1,
	rows: [{ id: 'factory-TasksFactory', elapsedMs: 2 }]
};
function fixture(receipt: unknown) {
	return {
		signal: new AbortController().signal,
		cancel: vi.fn(),
		command: async (_bin: string, args: string[]) =>
			args[0] === 'show'
				? JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
				: tree,
		tryCommand: vi.fn(async (_bin: string, _args: string[]) => ({
			ok: true as const,
			stdout: JSON.stringify(receipt)
		}))
	};
}
test('land runs pinned units once and accepts cached and unchanged work', async () => {
	for (const result of [
		valid,
		{ ...valid, cached: 1, rows: [] },
		{ ...valid, total: 0, base, rows: [] }
	]) {
		const runner = fixture(result);
		await expect(runLandingCheck(runner, target)).resolves.toMatchObject({
			tree,
			checkCount: result.total
		});
		expect(
			runner.tryCommand.mock.calls.filter(([bin]) => bin !== 'git').map((call) => call.slice(0, 2))
		).toEqual([['bun', ['src/cli/index.ts', 'test', 'units', '--commit', head, '--json']]]);
	}
});
test.each([
	{ head: base },
	{ tree: head },
	{ total: 0, rows: [] },
	{ passed: false },
	{ trial: true },
	{ rows: [] },
	{ rows: [...valid.rows, ...valid.rows], total: 2 },
	{ rows: [{ ...valid.rows[0], error: 'diff' }] }
])('reject mismatched, trial, duplicate or incomplete unit evidence %j', async (change) => {
	await expect(runLandingCheck(fixture({ ...valid, ...change }), target)).rejects.toThrow();
});
