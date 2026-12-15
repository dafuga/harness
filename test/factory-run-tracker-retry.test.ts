import { readFileSync, writeFileSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { expect, test, vi } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempDir } from './support/temporary';

async function exercise(
	fn: (call: ReturnType<typeof hostOutsideAdapter>, calls: () => string[]) => Promise<void>
) {
	await withTempDir('tracker-read-', async (root) => {
		writeFileSync(
			join(root, 'tracker'),
			`#!/bin/sh
echo "$1" >> calls
case "$2" in
 absent) echo "item missing" >&2; exit 1 ;;
 recovering) if [ -f attempted ]; then echo " restored "; exit 0; fi; touch attempted ;;
esac
echo "native service unavailable: diagnostic-marker" >&2
exit 1
`,
			{ mode: 0o700 }
		);
		vi.stubEnv('PATH', root + delimiter + process.env.PATH);
		vi.useFakeTimers({ toFake: ['setTimeout'] });
		try {
			const invoke = hostOutsideAdapter(root, join(root, 'out'));
			const call: typeof invoke = async (...args) => {
				const result = invoke(...args);
				void result.catch(() => {});
				await vi.runAllTimersAsync();
				return result;
			};
			await fn(call, () => readFileSync(join(root, 'calls'), 'utf8').trim().split('\n'));
		} finally {
			vi.useRealTimers();
			vi.unstubAllEnvs();
		}
	});
}

test.each([
	['read-item', 'show'],
	['read-approval', 'review']
])('retries a transient %s then returns the successful read', (action, verb) =>
	exercise(async (call, calls) => {
		await expect(call('tracker', action, { item: 'recovering' })).resolves.toEqual({
			content: 'restored'
		});
		expect(calls()).toEqual([verb, verb]);
	})
);

test('bounds repeated outages without putting diagnostics into a receipt', () =>
	exercise(async (call, calls) => {
		await expect(call('tracker', 'read', { item: 'offline' })).rejects.toMatchObject({
			code: 'TRACKER_UNAVAILABLE',
			message: expect.not.stringContaining('diagnostic-marker')
		});
		expect(calls()).toEqual(Array(9).fill('show'));
	}));

test('never repeats missing items, notes or review requests', () =>
	exercise(async (call, calls) => {
		await expect(call('tracker', 'read', { item: 'absent' })).rejects.toThrow();
		await expect(call('tracker', 'note', { item: 'offline', body: 'test' })).rejects.toThrow();
		await expect(
			call('tracker', 'request-review', { item: 'offline', body: 'test' })
		).rejects.toThrow();
		expect(calls()).toEqual(['show', 'note', 'alert']);
	}));
