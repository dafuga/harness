import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	isAllowedUiScreenshotHost,
	isUiPartTesterHost,
	localUiPartTesterHost,
	resetTrackerMachinesCacheForTests,
	resolveUiPartTransportHost,
	uiPartTesterHostRefusalReason,
	type TrackerMachineEntry
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { runUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemote';
import { verifyUiPartProof } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import { isLimitStepFailure, isResumableStepFailure } from '../src/commands/development-tooling/factory-command/factoryRunResume';
import { runUiVisualRepairLoop } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { transportFixture } from './support/uiPartTransportFixture';
import { fakeWireTester, wireRemoteStageDir } from './support/uiPartWireFixture';
import { withTempDir } from './support/temporary';

const os = vi.hoisted(() => ({ homedir: vi.fn(), hostname: vi.fn() }));
vi.mock('node:os', async (original) => ({ ...(await original<object>()), ...os }));

afterEach(() => {
	vi.unstubAllEnvs();
	resetTrackerMachinesCacheForTests();
});

const KNOWN_MACHINES: TrackerMachineEntry[] = [
	{ node: 'primary-dev-host', role: 'primary', status: 'ok' },
	{ node: 'render-worker-2', role: 'runner', status: 'ok' },
	{ node: 'legacy-runner-1', role: 'runner', status: 'ok' }
];

function withProfile(
	trackerJson: Record<string, unknown> | null,
	extra?: Record<string, unknown> | null
) {
	return (fn: () => void) =>
		withTempDir('ui-host-guard-', (home) => {
			os.homedir.mockReturnValue(home);
			os.hostname.mockReturnValue('primary-dev-host.local');
			const dir = join(home, '.config', 'harness');
			mkdirSync(dir, { recursive: true });
			if (trackerJson !== null) {
				writeFileSync(join(dir, 'tracker.json'), JSON.stringify(trackerJson));
			}
			if (extra !== undefined && extra !== null) {
				writeFileSync(join(dir, 'ui-render-host.json'), JSON.stringify(extra));
			}
			fn();
		});
}

describe('UI part host guard', () => {
	test('primary Mac with HARNESS_UI_REMOTE_HOST set to its own name is refused as tester AND as transport target', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub' })(() => {
			vi.stubEnv('HARNESS_UI_REMOTE_HOST', 'primary-dev-host');
			expect(isUiPartTesterHost()).toBe(false);
			expect(localUiPartTesterHost()).toBeUndefined();
			expect(() =>
				resolveUiPartTransportHost(
					{ HARNESS_UI_REMOTE_HOST: 'primary-dev-host' },
					{ listTrackerMachines: () => KNOWN_MACHINES }
				)
			).toThrow(/cannot be the local hub host/);
		});
	});

	test('unconfigured spoke/runner without ui-render-host.json or uiRenderHost is refused with a clear reason', async () => {
		await withProfile({ node: 'render-worker-2', role: 'spoke' })(() => {
			expect(isUiPartTesterHost()).toBe(false);
			expect(localUiPartTesterHost()).toBeUndefined();
			expect(uiPartTesterHostRefusalReason()).toMatch(/not configured.*ui-render-host\.json/);
		});
		await withProfile({ node: 'render-worker-2', role: 'runner' })(() => {
			expect(isUiPartTesterHost()).toBe(false);
			expect(uiPartTesterHostRefusalReason()).toMatch(/not configured/);
		});
	});

	test('conflicting profile (spoke node != ui-render-host.json) is refused as tester', async () => {
		await withProfile(
			{ node: 'render-worker-2', role: 'spoke' },
			{ host: 'different-worker' }
		)(() => {
			expect(isUiPartTesterHost()).toBe(false);
			expect(localUiPartTesterHost()).toBeUndefined();
			expect(uiPartTesterHostRefusalReason()).toMatch(/conflicts with local tracker node/);
		});
	});

	test('missing tracker profile is refused even if hostname or env matches', async () => {
		await withProfile(null, { host: 'render-worker-2' })(() => {
			os.hostname.mockReturnValue('render-worker-2');
			vi.stubEnv('HARNESS_UI_REMOTE_HOST', 'render-worker-2');
			expect(isUiPartTesterHost()).toBe(false);
		});
	});

	test('neutral default name remote-builder never counts as a tester match or live transport target', async () => {
		await withProfile({ node: 'remote-builder', role: 'spoke' })(() => {
			expect(isUiPartTesterHost()).toBe(false);
			expect(() =>
				resolveUiPartTransportHost(
					{ HARNESS_UI_REMOTE_HOST: 'remote-builder' },
					{ listTrackerMachines: () => [...KNOWN_MACHINES, { node: 'remote-builder', role: 'runner' }] }
				)
			).toThrow(/Invalid UI render host target/);
		});
	});

	test('live mode with no configuration stops with a clear error instead of returning remote-builder', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub' })(() => {
			expect(() =>
				resolveUiPartTransportHost({}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toThrow(/UI render host is not configured/);
		});
	});

	test('transport target unknown to tracker or marked primary in tracker is refused', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub' })(() => {
			expect(() =>
				resolveUiPartTransportHost(
					{ HARNESS_UI_REMOTE_HOST: 'unregistered-box' },
					{ listTrackerMachines: () => KNOWN_MACHINES }
				)
			).toThrow(/not a known tracker host-work target/);
			expect(() =>
				resolveUiPartTransportHost(
					{ HARNESS_UI_REMOTE_HOST: 'render-worker-2' },
					{ listTrackerMachines: () => undefined }
				)
			).toThrow(/Cannot verify transport target/);
		});
	});

	test('configured known tracker runner succeeds as transport target and valid spoke passes isUiPartTesterHost', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub', uiRenderHost: 'render-worker-2' })(() => {
			expect(
				resolveUiPartTransportHost({}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe('render-worker-2');
		});
		await withProfile({ node: 'render-worker-2', role: 'spoke' }, { host: 'render-worker-2' })(() => {
			expect(isUiPartTesterHost()).toBe(true);
			expect(localUiPartTesterHost()).toBe('render-worker-2');
			expect(uiPartTesterHostRefusalReason()).toBeUndefined();
		});
	});

	test('existing receipts with a previously recorded known tracker runner stay valid in proof checks while primary/unknown fail closed', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub' })(() => {
			// No HARNESS_UI_REMOTE_HOST set, verifying a historical receipt from legacy-runner-1
			expect(
				isAllowedUiScreenshotHost('legacy-runner-1', {}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe(true);
			expect(
				isAllowedUiScreenshotHost('render-worker-2', {}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe(true);
			// Primary Mac, neutral default, and unknown host are refused
			expect(
				isAllowedUiScreenshotHost('primary-dev-host', {}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe(false);
			expect(
				isAllowedUiScreenshotHost('remote-builder', {}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe(false);
			expect(
				isAllowedUiScreenshotHost('unknown-host', {}, { listTrackerMachines: () => KNOWN_MACHINES })
			).toBe(false);
		});
	});

	test('remote entry with PATH without tracker works on tester profile, refuses primary profile, and sender without tracker refuses', async () => {
		const input = transportFixture();
		const manifest = verifyUiPartProof(input, { host: 'render-worker-2' });

		// 1. Remote test computer with PATH="" (no tracker binary) and valid tester profile => WORKS
		await withTempDir('ui-remote-no-tracker-', async (root) => {
			os.homedir.mockReturnValue(root);
			const cfgDir = join(root, '.config', 'harness');
			mkdirSync(cfgDir, { recursive: true });
			writeFileSync(join(cfgDir, 'tracker.json'), JSON.stringify({ node: 'render-worker-2', role: 'spoke' }));
			writeFileSync(join(cfgDir, 'ui-render-host.json'), JSON.stringify({ host: 'render-worker-2' }));

			const stageDir = wireRemoteStageDir(root, manifest.runId);
			mkdirSync(stageDir, { recursive: true });
			writeFileSync(join(stageDir, 'manifest.json'), JSON.stringify(manifest));
			writeFileSync(join(stageDir, 'bundle.json'), input['ui-part-code']);
			writeFileSync(join(stageDir, 'request.json'), JSON.stringify(input));

			vi.stubEnv('VITEST', '');
			vi.stubEnv('PATH', '');
			resetTrackerMachinesCacheForTests();

			const outcome = await runUiPartRemoteStage({
				stageDir,
				repoRoot: root,
				planCommit: input.planCommit,
				part: input.part,
				target: input.target,
				tester: fakeWireTester,
				env: { PATH: '' }
			});
			expect(outcome.ok).toBe(true);
			expect(isAllowedUiScreenshotHost('render-worker-2', { PATH: '' })).toBe(true);
		});

		// 2. Remote entry with PATH="" and primary profile => REFUSED
		await withTempDir('ui-remote-primary-refused-', async (root) => {
			os.homedir.mockReturnValue(root);
			const cfgDir = join(root, '.config', 'harness');
			mkdirSync(cfgDir, { recursive: true });
			writeFileSync(join(cfgDir, 'tracker.json'), JSON.stringify({ node: 'primary-dev-host', role: 'hub' }));
			writeFileSync(join(cfgDir, 'ui-render-host.json'), JSON.stringify({ host: 'render-worker-2' }));

			const stageDir = wireRemoteStageDir(root, manifest.runId);
			mkdirSync(stageDir, { recursive: true });
			writeFileSync(join(stageDir, 'manifest.json'), JSON.stringify(manifest));
			writeFileSync(join(stageDir, 'bundle.json'), input['ui-part-code']);
			writeFileSync(join(stageDir, 'request.json'), JSON.stringify(input));

			vi.stubEnv('VITEST', '');
			vi.stubEnv('PATH', '');
			resetTrackerMachinesCacheForTests();

			await expect(
				runUiPartRemoteStage({
					stageDir,
					repoRoot: root,
					planCommit: input.planCommit,
					part: input.part,
					target: input.target,
					tester: fakeWireTester,
					env: { PATH: '' }
				})
			).rejects.toThrow(/not a UI render host role/i);

			// 3. Sender computer without tracker on PATH => REFUSED (tracker check stays mandatory)
			expect(() => resolveUiPartTransportHost({ PATH: '' }, { retryDelaysMs: [] })).toThrow(
				/Cannot verify transport target "render-worker-2" against tracker machines/
			);
		});
	});

	test('transient tracker dropout retries with backoff (fails twice then succeeds); persistent dropout stops resumable with 0 model rounds', async () => {
		await withProfile({ node: 'primary-dev-host', role: 'hub' }, { host: 'render-worker-2' })(async () => {
			// 1. Fails twice, succeeds on 3rd attempt
			let calls = 0;
			const slept: number[] = [];
			const host = resolveUiPartTransportHost(
				{ VITEST: '' },
				{
					listTrackerMachines: () => (++calls <= 2 ? undefined : KNOWN_MACHINES),
					retryDelaysMs: [10_000, 30_000, 60_000],
					sleepSync: (ms) => slept.push(ms)
				}
			);
			expect(host).toBe('render-worker-2');
			expect(calls).toBe(3);
			expect(slept).toEqual([10_000, 30_000]);

			// 2. Unknown host fails immediately with 0 retries (safety check stays strict)
			const unknownSlept: number[] = [];
			expect(() =>
				resolveUiPartTransportHost(
					{ VITEST: '', HARNESS_UI_REMOTE_HOST: 'unknown-host' },
					{
						listTrackerMachines: () => KNOWN_MACHINES,
						retryDelaysMs: [10_000, 30_000, 60_000],
						sleepSync: (ms) => unknownSlept.push(ms)
					}
				)
			).toThrow(/not a known tracker host-work target/);
			expect(unknownSlept).toEqual([]);

			// 3. Persistent tracker dropout exhausts retries, fails with stage=host + E_HOST_VERIFICATION_FAILED,
			// is resumable, and burns 0 model rounds in the visual repair loop
			const allSlept: number[] = [];
			let caught: (Error & { code?: string; stage?: string }) | undefined;
			try {
				resolveUiPartTransportHost(
					{ VITEST: '' },
					{
						listTrackerMachines: () => undefined,
						retryDelaysMs: [10_000, 30_000, 60_000],
						sleepSync: (ms) => allSlept.push(ms)
					}
				);
			} catch (err) {
				caught = err as Error & { code?: string; stage?: string };
			}
			expect(allSlept).toEqual([10_000, 30_000, 60_000]);
			expect(caught?.code).toBe('E_HOST_VERIFICATION_FAILED');
			expect(caught?.stage).toBe('host');
			expect(caught?.message).toMatch(/\[stage=host\].*Cannot verify transport target "render-worker-2"/);

			const failedReceipt = {
				stepId: 'test-part-and-eye-review',
				status: 'failed' as const,
				attempts: 1,
				costUsd: 0,
				outputs: [],
				error: caught?.message,
				errorCode: caught?.code
			};
			expect(isLimitStepFailure(failedReceipt)).toBe(true);
			expect(isResumableStepFailure('UIBuildFactory', failedReceipt)).toBe(true);

			let modelCalls = 0;
			const loopRes = await runUiVisualRepairLoop({
				triggerStep: 'test-part-and-eye-review',
				initialError: caught!.message,
				bag: {},
				runStep: async () => {
					modelCalls += 1;
					return { failed: true, error: caught!.message };
				}
			});
			expect(loopRes.recovered).toBe(false);
			expect(loopRes.rounds).toEqual([]);
			expect(modelCalls).toBe(0);
		});
	});
});
