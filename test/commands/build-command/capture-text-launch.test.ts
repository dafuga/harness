import type * as FsModule from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { openPartPage } from '../../../src/commands/development-tooling/build-command/part-tester/partPage';

const launches = vi.hoisted(() => [] as string[][]);
const tmpFs = vi.hoisted(() => ({
	statfs: () => ({ bavail: 1_000_000, bsize: 4096, files: 1_048_576, ffree: 500_000 })
}));
const browser = vi.hoisted(() => {
	const page = { setContent: async () => undefined };
	const context = { route: async () => undefined, newPage: async () => page };
	const opened = { newContext: async () => context, close: async () => undefined };
	const launch = async (options?: { args?: string[] }) => {
		launches.push(options?.args ?? []);
		return opened;
	};
	return { launch };
});
vi.mock('node:fs', async (importOriginal) => {
	const actual = await importOriginal<typeof FsModule>();
	return { ...actual, statfsSync: () => tmpFs.statfs() };
});
vi.mock('@playwright/test', () => ({ chromium: browser }));
vi.mock('../../../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => browser
}));

const grayText = '--disable-lcd-text';
beforeEach(() => {
	launches.splice(0);
	tmpFs.statfs = () => ({ bavail: 1_000_000, bsize: 4096, files: 1_048_576, ffree: 500_000 });
});

describe('the design and the built part are pictured with text in one mode', () => {
	// dcnuc3, 4 Dec: Open plan, Discuss and Plan step row failed 15-47% unmatched against crops
	// with gray text, because the tester's browser drew the same text with coloured LCD edges.
	test('the plan pictures an artboard with gray text', async () => {
		await inspectPlanBoard('.', '<html></html>', async () => undefined);
		expect(launches).toEqual([[grayText]]);
	});

	test('the tester pictures the built part with gray text, as the plan does', async () => {
		await (await openPartPage('')).close();
		await inspectPlanBoard('.', '<html></html>', async () => undefined);
		expect(launches[0]).toEqual([grayText]);
		expect(launches[1]).toEqual(launches[0]);
	});

	test('the tester leaves LCD text on only for a crop stored with LCD text', async () => {
		await (await openPartPage('', undefined, 'lcd')).close();
		await (await openPartPage('', undefined, 'gray')).close();
		expect(launches).toEqual([[], [grayText]]);
	});
});

describe('inspectPlanBoard crash retry and /tmp diagnostics (harness#1274)', () => {
	test('retries once on Chromium Target crashed and returns the second reading', async () => {
		let attempts = 0;
		const result = await inspectPlanBoard('.', '<html></html>', async () => {
			attempts += 1;
			if (attempts === 1) throw new Error('page.evaluate: Target crashed');
			return 'read-ok';
		});
		expect(result).toBe('read-ok');
		expect(launches).toHaveLength(2);
	});

	test('reports a full /tmp (out of inodes or space) clearly when the retry also crashes', async () => {
		tmpFs.statfs = () => ({ bavail: 1_000_000, bsize: 4096, files: 1_048_576, ffree: 0 });
		await expect(
			inspectPlanBoard('.', '<html></html>', async () => {
				throw new Error('page.evaluate: Target crashed');
			})
		).rejects.toThrow(
			/Chromium crashed after retry \(.*out of inodes \(0 free of 1048576\)\): page\.evaluate: Target crashed/i
		);
		expect(launches).toHaveLength(2);

		launches.splice(0);
		tmpFs.statfs = () => ({ bavail: 0, bsize: 4096, files: 1_048_576, ffree: 500_000 });
		await expect(
			inspectPlanBoard('.', '<html></html>', async () => {
				throw new Error('page.evaluate: Target crashed');
			})
		).rejects.toThrow(
			/Chromium crashed after retry \(.*is full \(0 MiB free\)\): page\.evaluate: Target crashed/i
		);
		expect(launches).toHaveLength(2);
	});

	test('reports a clear crash hint when /tmp has space, and does not retry non-crash errors', async () => {
		await expect(
			inspectPlanBoard('.', '<html></html>', async () => {
				throw new Error('page.evaluate: Target crashed');
			})
		).rejects.toThrow(
			/Chromium crashed after retry \(check host memory, load, or .*\): page\.evaluate: Target crashed/i
		);
		expect(launches).toHaveLength(2);

		launches.splice(0);
		await expect(
			inspectPlanBoard('.', '<html></html>', async () => {
				throw new Error('invalid artboard markup');
			})
		).rejects.toThrow('invalid artboard markup');
		expect(launches).toHaveLength(1);
	});
});
