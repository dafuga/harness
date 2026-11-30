import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { discoverQaThreads } from '../../src/services/agents-providers/qa-sync-service/discoverQaThreads';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';
import type {
	QaSlackMessage,
	QaSyncConfig,
	QaSyncState
} from '../../src/core/agents-providers/qaSync.types';

const parent: QaSlackMessage = { ts: '100.1', user: 'UBOT', text: '*Staging QA · #5 Logo*' };

function makeConfig(channels: string[]): QaSyncConfig {
	return {
		slack: { workspaceId: 'T1', channels },
		github: { owner: 'acme', repo: 'app' },
		threads: { authors: ['UBOT'], headingMarker: '#' }
	} as QaSyncConfig;
}

/** A run whose Slack history is served from the given channel map. */
function makeRun(byChannel: Record<string, QaSlackMessage[]>, channels = ['C1']) {
	const history = vi.fn(async (channel: string) => byChannel[channel] ?? []);
	const run = {
		config: makeConfig(channels),
		ports: { slack: { history } },
		report: { warnings: [] as string[] }
	} as unknown as QaRun;
	return { run, history };
}

function freshState(threads: QaSyncState['threads'] = {}): QaSyncState {
	return { version: 1, since: '50.0', threads };
}

test('new-thread stores a new QA parent at the first-run cursor', async () => {
	const { run, history } = makeRun({ C1: [parent] });
	const state = freshState();
	const result = await discoverQaThreads(run, state, '10.0');
	expect(history).toHaveBeenCalledWith('C1', '10.0');
	expect(result).toEqual([
		{
			thread: { channel: 'C1', parentTs: '100.1', issue: 5, cursor: '50.0', approved: [] },
			parent
		}
	]);
	expect(state.threads['C1:100.1']).toBe(result[0].thread);
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-discover-qa-threads',
			symbol: 'discoverQaThreads',
			state: 'new-thread',
			evidence: 'examples-cases',
			file: 'new-thread.json'
		},
		[
			{
				name: 'new QA parent is stored at the first-run cursor',
				input: { channel: 'C1', oldest: '10.0', since: '50.0', parent },
				output: result
			}
		]
	);
});

test('existing-thread-kept keeps stored cursor and approvals while the issue follows the heading', async () => {
	const { run } = makeRun({ C1: [parent] });
	const stored = {
		channel: 'C1',
		parentTs: '100.1',
		issue: 4,
		cursor: '120.0',
		approved: ['U1']
	};
	const state = freshState({ 'C1:100.1': stored });
	const result = await discoverQaThreads(run, state, '10.0');
	const kept = {
		channel: 'C1',
		parentTs: '100.1',
		issue: 5,
		cursor: '120.0',
		approved: ['U1']
	};
	expect(result[0].thread).toBe(stored);
	expect(result[0].thread).toEqual(kept);
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-discover-qa-threads',
			symbol: 'discoverQaThreads',
			state: 'existing-thread-kept',
			evidence: 'examples-cases',
			file: 'existing-thread-kept.json'
		},
		[
			{
				name: 'stored thread keeps cursor and approvals, issue follows heading',
				input: { channel: 'C1', oldest: '10.0', stored: { ...stored, issue: 4 }, parent },
				output: result
			}
		]
	);
});

test('ignores-non-qa skips other authors and messages without a numbered heading silently', async () => {
	const messages: QaSlackMessage[] = [
		{ ts: '1.0', user: 'UX', text: '#5 x' },
		{ ts: '2.0', user: 'UBOT', text: 'hello' },
		{ ts: '3.0', user: 'UBOT', text: 'intro\n#5' }
	];
	const { run } = makeRun({ C1: messages });
	const state = freshState();
	const result = await discoverQaThreads(run, state, '10.0');
	expect(result).toEqual([]);
	expect(run.report.warnings).toEqual([]);
	expect(state.threads).toEqual({});
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-discover-qa-threads',
			symbol: 'discoverQaThreads',
			state: 'ignores-non-qa',
			evidence: 'examples-cases',
			file: 'ignores-non-qa.json'
		},
		messages.map((message) => ({
			name: `ignores ${message.user} message "${message.text.split('\n')[0]}"`,
			input: { channel: 'C1', oldest: '10.0', message },
			output: []
		}))
	);
});

test('ambiguous-warns skips a heading that disagrees with the linked issues', async () => {
	const ambiguous: QaSlackMessage = {
		ts: '100.1',
		user: 'UBOT',
		text: '#5 Logo\n<https://github.com/acme/app/issues/7|a> https://github.com/acme/app/issues/8'
	};
	const { run } = makeRun({ C1: [ambiguous] });
	const state = freshState();
	const result = await discoverQaThreads(run, state, '10.0');
	expect(result).toEqual([]);
	expect(run.report.warnings).toEqual(['Skipped C1:100.1: heading #5 links issue(s) 7, 8.']);
	expect(state.threads).toEqual({});
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-discover-qa-threads',
			symbol: 'discoverQaThreads',
			state: 'ambiguous-warns',
			evidence: 'examples-cases',
			file: 'ambiguous-warns.json'
		},
		[
			{
				name: 'heading #5 disagreeing with linked issues 7 and 8 is skipped with a warning',
				input: { channel: 'C1', oldest: '10.0', parent: ambiguous },
				output: result
			}
		]
	);
});

test('channels-in-order reads every channel in configured order', async () => {
	const second: QaSlackMessage = { ts: '200.1', botId: 'UBOT', text: '*Staging QA · #5 Logo*' };
	const { run, history } = makeRun({ C1: [parent], C2: [second] }, ['C1', 'C2']);
	const state = freshState();
	const result = await discoverQaThreads(run, state, '10.0');
	expect(history.mock.calls.map(([channel]) => channel)).toEqual(['C1', 'C2']);
	expect(result.map(({ thread }) => thread.channel)).toEqual(['C1', 'C2']);
	expect(Object.keys(state.threads)).toEqual(['C1:100.1', 'C2:200.1']);
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-discover-qa-threads',
			symbol: 'discoverQaThreads',
			state: 'channels-in-order',
			evidence: 'examples-cases',
			file: 'channels-in-order.json'
		},
		[
			{
				name: 'channels are read in configured order with one QA parent each',
				input: { channels: ['C1', 'C2'], oldest: '10.0', parents: [parent, second] },
				output: result
			}
		]
	);
});
