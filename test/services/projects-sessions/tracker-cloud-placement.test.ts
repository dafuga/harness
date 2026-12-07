import type { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerLaunchPlacement } from '../../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import {
	cloudBaseNow,
	cloudRuntime,
	cloudTestNode,
	launchCloudItem,
	mockCloudLongRunScript
} from '../../support/trackerCloudLaunchFixture';
import { withTempRepo } from '../../support/temporary';

function cloudPlacementView(
	runtime: TrackerNativeRuntimeService
): Parameters<typeof trackerLaunchPlacement>[1] {
	return {
		machines: runtime.machines,
		now: () => cloudBaseNow,
		samples: () => [
			{
				node: cloudTestNode,
				at: new Date(cloudBaseNow).toISOString(),
				cpu_pct: 10,
				mem_free_mb: 16_000,
				runner: {
					enabled: true,
					automatic_enabled: true,
					last_tick_at: new Date(cloudBaseNow).toISOString(),
					last_error: null,
					capacity: {
						freeSlots: 10,
						projects: { harness: { freePct: 50, freeGB: 50 } },
						cloud: { enabled: true, freeSlots: 4, haikuFreeSlots: 4 }
					}
				}
			}
		]
	};
}

async function assertCloudHolds(runtime: TrackerNativeRuntimeService, database: DatabaseSync) {
	runtime.store.appendLocal({
		itemId: 'inelig0001',
		fields: {
			title: 'Send Slack message using Credential Vault',
			kind: 'task',
			status: 'open',
			project: 'Harness',
			computer: 'claude-cloud',
			model: 'claude-haiku-5-5'
		}
	});
	await launchCloudItem(runtime, 'inelig0001', 'claude-cloud');
	await runtime.scheduler!.tick(new AbortController().signal);
	expect(runtime.scheduler!.runnerStatus().waiting.inelig0001).toMatch(/cloud/i);

	runtime.store.appendLocal({
		itemId: 'haiku00001',
		fields: {
			title: 'Add unit docs',
			kind: 'task',
			status: 'open',
			project: 'Harness',
			computer: 'claude-cloud',
			cloud_eligible: 1,
			model: 'claude-haiku-5-5'
		}
	});
	await launchCloudItem(runtime, 'haiku00001', 'claude-cloud');
	await runtime.scheduler!.tick(new AbortController().signal);
	expect(
		database.prepare("SELECT state FROM runs WHERE item_id = 'haiku00001'").get()
	).toMatchObject({
		state: 'running'
	});
}

async function assertCapAndQuotaHolds(
	runtime: TrackerNativeRuntimeService,
	database: DatabaseSync
) {
	runtime.store.appendLocal({
		itemId: 'haiku00002',
		fields: {
			title: 'Add second unit docs',
			kind: 'task',
			status: 'open',
			project: 'Harness',
			computer: 'claude-cloud',
			cloud_eligible: 1,
			model: 'claude-haiku-5-5'
		}
	});
	await launchCloudItem(runtime, 'haiku00002', 'claude-cloud');
	await runtime.scheduler!.tick(new AbortController().signal);
	expect(
		database.prepare("SELECT state FROM runs WHERE item_id = 'haiku00002'").get()
	).toBeUndefined();
	expect(runtime.scheduler!.runnerStatus().waiting.haiku00002).toMatch(/haiku|cloud/i);

	runtime.store.writeMeta({ autolaunch_quota_claude: new Date(cloudBaseNow).toISOString() });
	runtime.store.appendLocal({
		itemId: 'sonnet0001',
		fields: {
			title: 'Refactor cloud parser',
			kind: 'task',
			status: 'open',
			project: 'Harness',
			computer: 'claude-cloud',
			cloud_eligible: 1,
			model: 'claude-sonnet-5-5'
		}
	});
	await launchCloudItem(runtime, 'sonnet0001', 'claude-cloud');
	await runtime.scheduler!.tick(new AbortController().signal);
	expect(runtime.scheduler!.runnerStatus().waiting.sonnet0001).toMatch(/claude quota/i);
}

function assertPlacementEligibility(runtime: TrackerNativeRuntimeService) {
	runtime.store.writeMeta({ autolaunch_quota_claude: '' });
	const view = cloudPlacementView(runtime);
	expect(
		trackerLaunchPlacement(
			{
				title: 'Document cloud workflow',
				project: 'Harness',
				cloud_eligible: true,
				model: 'claude-haiku-5-5'
			},
			view
		)?.node
	).toBe('claude-cloud');
	expect(
		trackerLaunchPlacement(
			{
				title: 'Document cloud workflow',
				project: 'Harness',
				cloud_eligible: false,
				model: 'claude-haiku-5-5'
			},
			view
		)?.node
	).not.toBe('claude-cloud');
}

test(
	'enforces configurable cloud Haiku cap, Claude quota guard, and cloud eligibility for placement and admission',
	{ timeout: 15_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Initial commit');
			const { database, runtime } = cloudRuntime(root, root, {
				claudeScript: mockCloudLongRunScript,
				cloudConfig: { enabled: true, maxConcurrent: 2, haikuMaxConcurrent: 1 }
			});
			try {
				await assertCloudHolds(runtime, database);
				await assertCapAndQuotaHolds(runtime, database);
				assertPlacementEligibility(runtime);
			} finally {
				await runtime.scheduler?.stop('haiku00001', AbortSignal.timeout(3000)).catch(() => {});
				database.close();
			}
		})
);
