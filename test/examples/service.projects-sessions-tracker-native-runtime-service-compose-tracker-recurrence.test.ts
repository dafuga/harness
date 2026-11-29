import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerRecurrence } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerRecurrence';
import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';
import type { TrackerNotificationService } from '../../src/services/projects-sessions/TrackerNotificationService';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerRecurringRepository } from '../../src/repositories/projects-sessions/TrackerRecurringRepository';
import { TrackerRecurringService } from '../../src/services/projects-sessions/TrackerRecurringService';

const unitId =
	'service.projects-sessions-tracker-native-runtime-service-compose-tracker-recurrence';
const symbol = 'composeTrackerRecurrence';
const evidence = 'examples-cases';

function fakeStore() {
	const exec = vi.fn();
	const store = { database: { exec } } as unknown as TrackerPersistenceService;
	return { exec, store };
}

function fakeNotifications() {
	return { enqueue: vi.fn() } as unknown as TrackerNotificationService;
}

/** An undefined result is recorded as a deterministic presence check instead of an omitted key. */
function presence(value: unknown) {
	return { present: value !== undefined };
}

/** Records one state's cases to its own evidence file. */
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

test('Returns undefined without recurring settings', () => {
	const { exec, store } = fakeStore();
	const notifications = fakeNotifications();
	const result = composeTrackerRecurrence(store, {} as TrackerNativeRuntimeOptions, notifications);

	expect(result).toBeUndefined();
	expect(exec).not.toHaveBeenCalled();
	record('no-recurring-settings-returns-undefined', [
		{
			name: 'empty options with a notification service return no recurrence',
			input: { options: {}, notificationsProvided: true },
			output: { ...presence(result), execCalls: exec.mock.calls.length }
		}
	]);
});

test('Returns undefined without a notification service', () => {
	const { exec, store } = fakeStore();
	const result = composeTrackerRecurrence(store, { recurring: {} } as TrackerNativeRuntimeOptions);

	expect(result).toBeUndefined();
	expect(exec).not.toHaveBeenCalled();
	record('no-notifications-returns-undefined', [
		{
			name: 'recurring settings without notifications return no recurrence',
			input: { options: { recurring: {} }, notificationsProvided: false },
			output: { ...presence(result), execCalls: exec.mock.calls.length }
		}
	]);
});

test('Builds the schedule repository and worker without job commands', () => {
	const { exec, store } = fakeStore();
	const notifications = fakeNotifications();
	const options = { recurring: {}, now: () => 5 } as TrackerNativeRuntimeOptions;
	const result = composeTrackerRecurrence(store, options, notifications);

	expect(result?.repo).toBeInstanceOf(TrackerRecurringRepository);
	expect(result?.worker).toBeInstanceOf(TrackerRecurringService);
	expect(result?.jobs).toBeUndefined();
	expect(exec).toHaveBeenCalledTimes(1);
	expect(exec).toHaveBeenCalledWith(expect.any(String));
	record('builds-repo-and-worker-without-job-runner', [
		{
			name: 'recurring settings with a clock of 5 build the repository and worker without jobs',
			input: { options: { recurring: {}, nowReturns: 5 }, notificationsProvided: true },
			output: {
				repoBuilt: result?.repo instanceof TrackerRecurringRepository,
				workerBuilt: result?.worker instanceof TrackerRecurringService,
				jobs: presence(result?.jobs),
				execCalls: exec.mock.calls.length,
				schemaArgumentType: typeof exec.mock.calls[0]?.[0]
			}
		}
	]);
});
