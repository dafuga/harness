import { describe, expect, test } from 'vitest';
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';

/**
 * A command that starts a helper in a session of its own, as a CLI that wakes a background
 * service does. The helper outlives the command and keeps its output pipes open for `helperMs`.
 */
const withHelper = (helperMs: number, after: string) =>
	[
		"const { spawn } = require('node:child_process');",
		`const wait = 'setTimeout(() => undefined, ${helperMs})';`,
		"spawn(process.execPath, ['-e', wait], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] }).unref();",
		"process.stdout.write('told');",
		after
	].join('\n');

const helperMs = 12_000;
const elapsed = async (work: Promise<unknown>) => {
	const started = performance.now();
	const outcome = await work.then(
		(value) => ({ value }),
		(error: Error) => ({ error })
	);
	return { ...outcome, ms: performance.now() - started };
};

describe('a command whose helper left its process group and holds the output pipes', () => {
	const adapter = new BoundedCommandAdapter();

	test('that never returns is stopped at its bound, not when the helper lets go', async () => {
		const hung = withHelper(helperMs, 'setTimeout(() => undefined, 60_000);');
		const ran = await elapsed(adapter.run(process.execPath, ['-e', hung], { timeoutMs: 400 }));
		expect((ran as { error?: Error }).error?.message).toMatch(/timed out|deadline|400/i);
		expect(ran.ms).toBeLessThan(6_000);
	}, 20_000);

	test('that has exited returns its exit code and what it wrote, without waiting for the helper', async () => {
		const done = withHelper(helperMs, 'process.exitCode = 3;');
		const ran = await elapsed(adapter.run(process.execPath, ['-e', done], { timeoutMs: 30_000 }));
		expect((ran as { value?: { code: number; stdout: Buffer } }).value).toMatchObject({ code: 3 });
		expect(String((ran as { value: { stdout: Buffer } }).value.stdout)).toBe('told');
		expect(ran.ms).toBeLessThan(6_000);
	}, 20_000);
});
