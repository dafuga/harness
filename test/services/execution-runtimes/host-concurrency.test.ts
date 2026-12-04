import { ProcessIdentityAdapter } from '../../../src/services/agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { withModuleModelTurn } from '../../../src/services/execution-runtimes/host-concurrency-service/withModuleModelTurn';
import {
	moduleTaskCheckLabel,
	resourceRequestSchema
} from '../../../src/core/execution-runtimes/resourceTypes';
import { resourceQueueFixture } from '../../support/resourceFixture';
import { afterEach, expect, test, vi } from 'vitest';
import { HostConcurrencyService } from '../../../src/services/execution-runtimes/HostConcurrencyService';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';

test('paces aggregate launcher and module admissions across connections and preserves leases on pressure', () =>
	measureWorkload('service.execution-runtimes-host-concurrency', 'shared-admission', () =>
		withTempDir('host-concurrency-', async (home) => {
			let now = 180_000;
			const sample = {
				cores: 10,
				load: 4,
				totalMB: 65_536,
				availableMB: 50_000,
				pressure: 'normal',
				swapMB: 0
			};
			const identity = new ProcessIdentityAdapter();
			const options = { home, now: () => now, sample: () => sample, identity };
			const launcher = new HostConcurrencyService(options);
			const worker = new HostConcurrencyService(options);
			try {
				expect(launcher.launcher(20).sessions).toEqual({ current: 20, target: 21 });
				expect(launcher.launcher(20, true).freeSlots).toBe(0);
				expect(worker.tryModule()).toBeNull();
				now += 15_000;
				const lease = worker.tryModule();
				expect(lease).toBeTypeOf('function');
				expect(launcher.launcher(21).sessions).toEqual({ current: 22, target: 22 });
				now += 15_000;
				sample.swapMB = 32;
				expect(launcher.launcher(21).freeSlots).toBe(0);
				expect(worker.tryModule()).toBeNull();
				expect(launcher.launcher(21).sessions).toEqual({ current: 22, target: 22 });
				now += 15_000;
				sample.pressure = 'warn';
				expect(worker.tryModule()).toBeNull();
				now += 15_000;
				sample.pressure = 'normal';
				sample.availableMB = 10_000;
				expect(worker.tryModule()).toBeNull();
				now += 15_000;
				sample.availableMB = 50_000;
				sample.load = 21;
				expect(worker.tryModule()).toBeNull();
				now += 120_000;
				expect(launcher.launcher(21).reason).toMatch(/sustained CPU load/);
				now += 15_000;
				sample.load = 4;
				expect(launcher.launcher(21).freeSlots).toBe(1);
				lease?.();
				expect(launcher.launcher(21).sessions.current).toBe(21);
			} finally {
				worker.close();
				launcher.close();
			}
		})
	));

const cleanup: Array<() => void> = [];
afterEach(() => cleanup.splice(0).forEach((close) => close()));

test('a module model turn supplies an identity without a CPU reservation for its local check', async () => {
	const { home, service } = resourceQueueFixture(cleanup);
	await withModuleModelTurn(async (context) => {
		expect(service.queue.all()).toMatchObject([{ modelTurn: true, state: 'running' }]);
		await service.run(
			resourceRequestSchema.parse({ priority: 'agent-test' }),
			async () => {
				expect(service.queue.all()[1]).toMatchObject({
					parentId: context.id,
					label: moduleTaskCheckLabel,
					priority: 'coding',
					state: 'running'
				});
			},
			{ env: context.env }
		);
		expect(service.queue.all()).toHaveLength(1);
	}, home);
	expect(service.queue.all()).toEqual([]);
});

test('admits a 50-worker pool when headroom holds and pauses with every lease intact', () =>
	measureWorkload('service.execution-runtimes-host-concurrency', 'fifty-worker-ramp', () =>
		withTempDir('host-concurrency-ramp-', async (home) => {
			let now = 180_000;
			let availableMB = 43_000;
			const controller = new HostConcurrencyService({
				home,
				now: () => now,
				identity: new ProcessIdentityAdapter(),
				sample: () => ({
					cores: 10,
					load: 5,
					totalMB: 65_536,
					availableMB,
					pressure: 'normal',
					swapMB: 0
				})
			});
			const identity = vi.spyOn(ProcessIdentityAdapter.prototype, 'find').mockReturnValue({
				exists: true,
				startedAt: 'fixture process'
			});
			const leases: (() => void)[] = [];
			try {
				for (let count = 1; count <= 50; count += 1) {
					const release = controller.tryModule();
					expect(release, `worker ${count}`).not.toBeNull();
					if (release) leases.push(release);
					expect(controller.tryModule()).toBeNull();
					availableMB -= 512;
					now += 15_000;
				}
				expect(controller.status().sessions.current).toBe(50);
				availableMB = 9700;
				now += 15_000;
				expect(controller.status()).toMatchObject({
					sessions: { current: 50, target: 50 },
					freeSlots: 0,
					reason: expect.stringContaining('15%')
				});
			} finally {
				leases.reverse().forEach((release) => release());
				controller.close();
				identity.mockRestore();
			}
		})
	));
