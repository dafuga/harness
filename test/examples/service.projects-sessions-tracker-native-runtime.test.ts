import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';

const unitId = 'service.projects-sessions-tracker-native-runtime';
const symbol = 'TrackerNativeRuntimeService';
const evidence = 'examples-cases';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

function constructionError(options: unknown): string {
	let message = '';
	try {
		new TrackerNativeRuntimeService(
			new DatabaseSync(':memory:'),
			options as TrackerNativeRuntimeOptions
		);
	} catch (caught) {
		message = caught instanceof TypeError ? caught.message : String(caught);
	}
	return message;
}

test('a minimal hub runtime constructs and reports no spoke links', () => {
	const database = new DatabaseSync(':memory:');
	const options = { node: 'hub-1', role: 'hub', now: () => 1780000000000 };
	const runtime = new TrackerNativeRuntimeService(database, options as TrackerNativeRuntimeOptions);
	expect(runtime.role).toBe('hub');
	expect(runtime.now()).toBe(1780000000000);
	expect(runtime.spokeStatus()).toEqual({ disabled: true });
	expect(runtime.store.node).toBe('hub-1');
	expect(runtime.machines).toBeDefined();
	expect(runtime.notifications).toBeUndefined();
	database.close();
	record('hub-without-links-reports-disabled-spoke-status', [
		{ name: 'hub role is reported', input: options, output: { role: 'hub' } },
		{ name: 'no spoke links means disabled status', input: options, output: { disabled: true } }
	]);
});

test('a minimal spoke runtime has role spoke', async () => {
	const database = new DatabaseSync(':memory:');
	const options = { node: 'spoke-1', role: 'spoke', now: () => 1780000000000 };
	const runtime = new TrackerNativeRuntimeService(database, options as TrackerNativeRuntimeOptions);
	expect(runtime.role).toBe('spoke');
	expect(runtime.spokeStatus()).toEqual({ disabled: true });
	expect(runtime.sync).toBeUndefined();
	await expect(runtime.runLinks(new AbortController().signal)).resolves.toBeUndefined();
	expect(() => runtime.kickLinks()).not.toThrow();
	database.close();
	record('spoke-without-links-also-constructs', [
		{ name: 'spoke role is reported', input: options, output: { role: 'spoke' } },
		{ name: 'spoke without links has no sync worker', input: options, output: { sync: null } }
	]);
});

test('a hub with links is rejected', () => {
	const options = { node: 'h', role: 'hub', links: [{}] };
	const message = constructionError(options);
	expect(message).toBe('A Tracker hub cannot have spoke links');
	record('hub-cannot-have-spoke-links', [
		{ name: 'hub with one link throws', input: options, error: message }
	]);
});

test('recurrence without a hub webhook is rejected', () => {
	const spoke = { node: 's', role: 'spoke', recurring: {} };
	const hub = { node: 'h', role: 'hub', recurring: {} };
	const expected = 'Tracker recurrence needs a hub with a configured notification outbox';
	const spokeMessage = constructionError(spoke);
	const hubMessage = constructionError(hub);
	expect(spokeMessage).toBe(expected);
	expect(hubMessage).toBe(expected);
	record('recurrence-needs-a-hub-with-a-webhook-outbox', [
		{ name: 'spoke with recurrence throws', input: spoke, error: spokeMessage },
		{ name: 'hub without notification outbox throws', input: hub, error: hubMessage }
	]);
});

test('two links of the same kind are rejected', () => {
	const options = { node: 's', role: 'spoke', links: [{}, {}] };
	const message = constructionError(options);
	expect(message).toBe('Duplicate Tracker spoke link');
	record('duplicate-link-kinds-are-rejected', [
		{ name: 'two hub-kind links throw', input: options, error: message }
	]);
});
