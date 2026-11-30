import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { discoverQaThreads } from '../../src/services/agents-providers/qa-sync-service/discoverQaThreads';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';
import type {
	QaSlackMessage,
	QaSlackReader,
	QaSyncState
} from '../../src/core/agents-providers/qaSync.types';

const UNIT_ID = 'service.agents-providers-qa-sync-service-discover-qa-threads';
const OLDEST = '1700000000.000000';
const PARENT_TS = '1700000001.000100';
const KEY = `C1:${PARENT_TS}`;

const config = {
	slack: { channels: ['C1'] },
	threads: { authors: ['B1'], headingMarker: 'QA #' },
	github: { owner: 'acme', repo: 'app' }
};

function meta(state: string) {
	return {
		unitId: UNIT_ID,
		symbol: 'discoverQaThreads',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

function fakeRun(messages: QaSlackMessage[]) {
	const history: QaSlackReader['history'] = vi.fn(async () => messages);
	const warnings: string[] = [];
	const run = { config, ports: { slack: { history } }, report: { warnings } } as QaRun;
	return { run, history, warnings };
}

const qaParent: QaSlackMessage = { ts: PARENT_TS, text: 'QA #42 login flow', botId: 'B1' };
const plainMessage: QaSlackMessage = { ts: '1700000002.000100', text: 'hello', user: 'U9' };

test('Finds a QA parent and creates its thread state', async () => {
	const messages = [qaParent, plainMessage];
	const { run, history, warnings } = fakeRun(messages);
	const state: QaSyncState = { version: 1, since: '1699999999.000000', threads: {} };

	const result = await discoverQaThreads(run, state, OLDEST);

	expect(history).toHaveBeenCalledWith('C1', OLDEST);
	expect(result).toHaveLength(1);
	expect(result[0].parent.ts).toBe(PARENT_TS);
	expect(state.threads[KEY]).toEqual({
		channel: 'C1',
		parentTs: PARENT_TS,
		issue: 42,
		cursor: '1699999999.000000',
		approved: []
	});
	expect(result[0].thread).toBe(state.threads[KEY]);
	expect(warnings).toEqual([]);
	recordExampleCases(meta('finds-new-qa-thread-and-creates-state'), [
		{
			name: 'QA heading from a configured bot beside a plain user message',
			input: { channel: 'C1', oldest: OLDEST, since: state.since, messages },
			output: result
		}
	]);
});

test('Keeps a stored thread state and updates its issue', async () => {
	const { run } = fakeRun([qaParent]);
	const stored = {
		channel: 'C1',
		parentTs: PARENT_TS,
		issue: 41,
		cursor: '1700000005.000000',
		approved: ['U1']
	};
	const state: QaSyncState = {
		version: 1,
		since: '1699999999.000000',
		threads: { [KEY]: stored }
	};

	const result = await discoverQaThreads(run, state, OLDEST);

	expect(result).toHaveLength(1);
	expect(result[0].thread).toBe(stored);
	expect(stored).toEqual({
		channel: 'C1',
		parentTs: PARENT_TS,
		issue: 42,
		cursor: '1700000005.000000',
		approved: ['U1']
	});
	recordExampleCases(meta('keeps-stored-state-and-updates-issue'), [
		{
			name: 'stored thread at issue 41 with a newer cursor and an approval',
			input: { channel: 'C1', oldest: OLDEST, stored: { issue: 41, cursor: stored.cursor } },
			output: result
		}
	]);
});

test('Warns about and skips a heading that links a different issue', async () => {
	const ambiguous: QaSlackMessage = {
		ts: PARENT_TS,
		text: 'QA #42 fix\nhttps://github.com/acme/app/issues/43',
		botId: 'B1'
	};
	const { run, warnings } = fakeRun([ambiguous]);
	const state: QaSyncState = { version: 1, since: '1699999999.000000', threads: {} };

	const result = await discoverQaThreads(run, state, OLDEST);

	expect(result).toEqual([]);
	expect(state.threads).toEqual({});
	expect(warnings).toEqual([`Skipped ${KEY}: heading #42 links issue(s) 43.`]);
	recordExampleCases(meta('warns-and-skips-ambiguous-heading'), [
		{
			name: 'QA heading 42 whose issue link names issue 43',
			input: { channel: 'C1', oldest: OLDEST, messages: [ambiguous] },
			output: result
		},
		{
			name: 'warnings reported after the skip',
			input: { channel: 'C1', oldest: OLDEST },
			output: warnings
		}
	]);
});
