import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { DatabaseSync } from 'node:sqlite';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostModelPolicy } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import type { TrackerHostLaunchConfig } from '../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerDispatchItem } from '../../src/services/agents-providers/TrackerDispatcherService.types';
import { trackerTaskType } from '../../src/utils/agents-providers/trackerTaskType';

const itemId = 'item123456';
const fields = { title: 'Fix the login bug', project: 'harbor' };
const item = { id: itemId, title: fields.title, project: fields.project } as TrackerDispatchItem;
const clock = 1780000000000;

function makeStore() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	return new TrackerPersistenceService(database, 'hub', { now: () => clock });
}

function limitsConfig() {
	return { maxRetries: 2, defaultEtaMinutes: 30, stallMinutes: 20, maxRunMinutes: 240 };
}

function recordCase(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-native-runtime-service-tracker-host-model-pick',
			symbol: 'trackerHostModelPolicy',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

test('policy repeats the configured run limits', () => {
	const store = makeStore();
	const config = limitsConfig() as TrackerHostLaunchConfig;
	const policy = trackerHostModelPolicy(store, config, { now: () => clock });
	expect(policy.maxRetries).toBe(2);
	expect(policy.defaultEtaMinutes).toBe(30);
	expect(policy.stallMinutes).toBe(20);
	expect(policy.maxRunMinutes).toBe(240);
	const bare = trackerHostModelPolicy(store, {} as TrackerHostLaunchConfig, { now: () => clock });
	expect(bare.maxRetries).toBeUndefined();
	expect(bare.defaultEtaMinutes).toBeUndefined();
	expect(bare.stallMinutes).toBeUndefined();
	expect(bare.maxRunMinutes).toBeUndefined();
	recordCase('exposes-configured-limits', 'configured limits are repeated', config, {
		maxRetries: policy.maxRetries,
		defaultEtaMinutes: policy.defaultEtaMinutes
	});
});

test('taskType returns what trackerTaskType returns', () => {
	const store = makeStore();
	const policy = trackerHostModelPolicy(store, {} as TrackerHostLaunchConfig, {
		now: () => clock
	});
	expect(policy.taskType(item)).toEqual(trackerTaskType(item));
	recordCase(
		'task-type-delegates-to-the-classifier',
		'taskType delegates to trackerTaskType',
		item,
		policy.taskType(item)
	);
});

test('pickModel returns the fixed error text for an unknown item', () => {
	const store = makeStore();
	const policy = trackerHostModelPolicy(store, {} as TrackerHostLaunchConfig, {
		now: () => clock
	});
	let result: unknown;
	expect(() => {
		result = policy.pickModel(item);
	}).not.toThrow();
	expect(result).toEqual({ error: 'Tracker model cannot be selected for this task' });
	recordCase(
		'pick-model-reports-an-error-for-an-unknown-item',
		'unknown item yields the fixed error',
		item,
		result
	);
});

test('pickModel selects a rung for an item in the journal', () => {
	const store = makeStore();
	store.appendLocal({ itemId, fields });
	const policy = trackerHostModelPolicy(store, {} as TrackerHostLaunchConfig, {
		now: () => clock
	});
	const result = policy.pickModel(item) as {
		error?: string;
		rung: { cli: string; model: string };
		taskType: string;
	};
	expect('error' in result).toBe(false);
	expect(['claude', 'codex']).toContain(result.rung.cli);
	expect(typeof result.rung.model).toBe('string');
	expect(result.rung.model.length).toBeGreaterThan(0);
	expect(result.taskType).toEqual(trackerTaskType(item));
	recordCase('pick-model-returns-a-rung-for-a-stored-item', 'stored item gets a rung', item, {
		cli: result.rung.cli,
		taskType: result.taskType
	});
});

test('the injected clock is read on each pick', () => {
	const store = makeStore();
	store.appendLocal({ itemId, fields });
	const now = vi.fn(() => clock);
	const policy = trackerHostModelPolicy(store, {} as TrackerHostLaunchConfig, { now });
	policy.pickModel(item);
	const first = now.mock.calls.length;
	expect(first).toBeGreaterThanOrEqual(1);
	const second = policy.pickModel(item);
	expect(now.mock.calls.length).toBeGreaterThan(first);
	expect('error' in (second as object)).toBe(false);

	const emptyNow = vi.fn(() => clock);
	const empty = trackerHostModelPolicy(makeStore(), {} as TrackerHostLaunchConfig, {
		now: emptyNow
	});
	expect(empty.pickModel(item)).toEqual({
		error: 'Tracker model cannot be selected for this task'
	});
	expect(emptyNow).not.toHaveBeenCalled();
	recordCase('no-clock-needed-the-clock-is-read-on-each-pick', 'clock read per pick', item, {
		firstCalls: first,
		afterSecondCalls: now.mock.calls.length
	});
});
