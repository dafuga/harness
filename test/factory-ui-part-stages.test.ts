import { readdirSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempDir } from './support/temporary';
import { fixture, targets } from './support/uiPartStageFixture';
const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: load
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	isUiPartTesterHost: () => true
}));

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

// A pending native call must fail the current target without waiting for the test runner timeout.
async function outcome(task: Promise<unknown>) {
	let result: unknown = 'still pending';
	void task.then(
		(value) => {
			result = value;
		},
		(error) => {
			result = error;
		}
	);
	await vi.advanceTimersByTimeAsync(90_000);
	return result;
}

test('two sequential targets reuse only trusted runtime bytes and mount both targets independently', () =>
	withTempDir('part-pair-', async (root) => {
		const f = fixture(root, load);
		const first = await f.run(0);
		vi.useFakeTimers();
		f.stall('runtime-build');
		const second = await outcome(f.run(1));
		expect(second, 'second target stalled rebuilding the same runtime').toMatchObject({
			passed: true,
			part: 'Navigation'
		});
		expect(first).toMatchObject({ passed: true, part: 'Masthead' });
		expect(f.build).toHaveBeenCalledOnce();
		expect(f.launch).toHaveBeenCalledTimes(2);
		expect(f.mounts).toEqual(targets.map((t) => expect.stringContaining('/' + t.path)));
		// Each viewport captures both the viewport shot and the full-page proof shot (bab622ff108).
		expect(f.events.filter((e) => e.startsWith('screenshot-'))).toEqual([
			'screenshot-1440',
			'screenshot-1440',
			'screenshot-768',
			'screenshot-768',
			'screenshot-390',
			'screenshot-390',
			'screenshot-1440',
			'screenshot-1440',
			'screenshot-768',
			'screenshot-768',
			'screenshot-390',
			'screenshot-390'
		]);
		expect(f.contextClose).toHaveBeenCalledTimes(2);
		expect(f.browserClose).toHaveBeenCalledTimes(2);
		expect(readdirSync(f.out)).toHaveLength(2);
		expect(vi.getTimerCount()).toBe(0);
	}));

test.each([
	'runtime-build',
	'runtime-read',
	'browser-load',
	'browser-launch',
	'context-open',
	'route-install',
	'page-open',
	'viewport-390',
	'navigate-390',
	'inspect-390',
	'screenshot-390',
	'context-close',
	'browser-close'
])('fails closed at %s and releases acquired resources', (stage) =>
	withTempDir('part-stage-', async (root) => {
		const f = fixture(root, load);
		const first = stage.startsWith('runtime-');
		if (!first) await f.run(0);
		vi.useFakeTimers();
		f.stall(stage);
		const result = await outcome(f.run(first ? 0 : 1));
		expect(result).toMatchObject({
			code: 'PART_REVIEW_FAILED',
			message: expect.stringContaining(stage)
		});
		expect(String(result)).toMatch(/timed out/i);
		expect(readdirSync(f.out).filter((entry) => entry.startsWith('part-'))).toHaveLength(first ? 0 : 1);
		if (first) expect(f.launch).not.toHaveBeenCalled();
		else if (!stage.startsWith('browser-l')) expect(f.browserClose).toHaveBeenCalledTimes(2);
		if (!first && !['browser-load', 'browser-launch', 'context-open'].includes(stage))
			expect(f.contextClose).toHaveBeenCalledTimes(2);
		expect(vi.getTimerCount()).toBe(0);
	})
);

test('a late launch is closed and a timed out runtime can retry without reusing failure', () =>
	withTempDir('part-late-', async (root) => {
		const f = fixture(root, load);
		vi.useFakeTimers();
		f.stall('runtime-build');
		expect(await outcome(f.run(0))).toMatchObject({ code: 'PART_REVIEW_FAILED' });
		f.stall('');
		let finish!: (value: unknown) => void;
		load.mockResolvedValueOnce({
			launch: () =>
				new Promise((resolve) => {
					finish = resolve;
				})
		});
		expect(await outcome(f.run(0))).toMatchObject({
			code: 'PART_REVIEW_FAILED',
			message: expect.stringContaining('browser-launch')
		});
		finish({ close: f.browserClose });
		await vi.advanceTimersByTimeAsync(1);
		expect(f.browserClose).toHaveBeenCalledOnce();
		expect(readdirSync(f.out)).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	}));

test('a rejected launch reports only its stage and never raw host details', () =>
	withTempDir('part-error-', async (root) => {
		const f = fixture(root, load);
		f.launch.mockRejectedValueOnce(Error('private fixture detail'));
		const result = await f.run(0).catch((error: Error) => error);
		expect(String(result)).not.toContain('private fixture detail');
		expect(result).toMatchObject({
			code: 'PART_REVIEW_FAILED',
			message: expect.stringContaining('browser-launch')
		});
		expect(readdirSync(f.out)).toEqual([]);
	}));
