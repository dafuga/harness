import type * as childProcess from 'node:child_process';
import { expect, test, vi } from 'vitest';
import * as fixture from '../../support/trackerBackupFixture';

const children = vi.hoisted(() => ({ timeouts: [] as number[] }));

vi.mock('node:child_process', async (original) => ({
	...(await original<typeof childProcess>()),
	execFile: (
		_file: string,
		_args: string[],
		options: { timeout: number },
		done: (error: null, result: { stdout: string }) => void
	) => {
		children.timeouts.push(options.timeout);
		done(null, { stdout: '[]' });
	}
}));

// The writers take about 2 s alone but passed 15 s on a loaded shared check (bsvg0p).
test('the concurrent backup writers keep a time budget that survives shared-check load', async () => {
	await fixture.concurrentBackupWinners('unused');
	expect(children.timeouts).toHaveLength(2);
	for (const timeout of children.timeouts) expect(timeout).toBeGreaterThanOrEqual(60_000);
	// The test must outlast its children, so a stuck writer is reported as the child failing.
	const budgets: Record<string, unknown> = { ...fixture };
	expect(budgets.concurrentBackupTestTimeoutMs).toBeGreaterThanOrEqual(
		Math.max(...children.timeouts) + 30_000
	);
});
