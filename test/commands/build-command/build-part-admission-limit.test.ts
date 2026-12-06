import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { partLimit } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';

test('partLimit does not start counting until resource admission calls start()', async () => {
	const limit = partLimit(60);
	try {
		await delay(100);
		expect(limit.signal.aborted).toBe(false);
		limit.start();
		await delay(100);
		expect(limit.signal.aborted).toBe(true);
		expect(limit.signal.reason).toBeInstanceOf(DOMException);
		expect((limit.signal.reason as DOMException).name).toBe('TimeoutError');
	} finally {
		limit.clear();
	}
});
