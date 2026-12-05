import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { discoverQaThreads } from '../../src/services/agents-providers/qa-sync-service/discoverQaThreads';
import type { QaRun } from '../../src/services/agents-providers/qa-sync-service/qaRun.types';
import type { QaSlackMessage, QaSyncState } from '../../src/core/agents-providers/qaSync.types';

const symbol = 'discoverQaThreads';
const unitId = 'service.agents-providers-qa-sync-service-discover-qa-threads';

const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);

const qaParent: QaSlackMessage = { ts: '100.1', user: 'UBOT', text: '*Staging QA · #5 Logo*' };

function makeRun(channels: string[], byChannel: Record<string, QaSlackMessage[]>) {
	const report = { warnings: [] as string[] };
	const history = vi.fn(async (channel: string) => byChannel[channel] ?? []);
	const run = {
		config: {
			slack: { channels },
			github: { owner: 'acme', repo: 'app' },
			threads: { authors: ['UBOT'], headingMarker: '#' }
		},
		ports: { slack: { history } },
		report
	} as QaRun;
	return { run, report, history };
}

test('A new QA parent gets a thread stored in state starting at the first-run cursor', async () => {
	const { run, history } = makeRun(['C1'], { C1: [qaParent] });
	const state: QaSyncState = { version: 1, since: '50.0', threads: {} };

	const result = await discoverQaThreads(run, state, '10.0');

	expect(history).toHaveBeenCalledWith('C1', '10.0');
	expect(result).toEqual([
		{
			thread: { channel: 'C1', parentTs: '100.1', issue: 5, cursor: '50.0', approved: [] },
			parent: qaParent
		}
	]);
	expect(state.threads['C1:100.1']).toBe(result[0].thread);
	record('new-thread', [
		{
			name: 'new QA parent in C1 with first-run cursor 50.0',
			input: { channels: ['C1'], oldest: '10.0', parent: qaParent, since: '50.0' },
			output: result
		}
	]);
});

test('A stored thread keeps its cursor and approvals while its issue follows the heading', async () => {
	const { run } = makeRun(['C1'], { C1: [qaParent] });
	const state: QaSyncState = {
		version: 1,
		since: '50.0',
		threads: {
			'C1:100.1': { channel: 'C1', parentTs: '100.1', issue: 4, cursor: '120.0', approved: ['U1'] }
		}
	};
	const stored = state.threads['C1:100.1'];

	const result = await discoverQaThreads(run, state, '10.0');

	expect(result[0].thread).toBe(stored);
	expect(stored).toEqual({
		channel: 'C1',
		parentTs: '100.1',
		issue: 5,
		cursor: '120.0',
		approved: ['U1']
	});
	record('existing-thread-kept', [
		{
			name: 'stored thread at issue 4 with cursor 120.0 and approval U1',
			input: { channels: ['C1'], parent: qaParent, storedIssue: 4 },
			output: result
		}
	]);
});

test('Messages from other authors or without a numbered heading are ignored silently', async () => {
	const messages: QaSlackMessage[] = [
		{ ts: '1.0', user: 'UX', text: '#5 x' },
		{ ts: '2.0', user: 'UBOT', text: 'hello' },
		{ ts: '3.0', user: 'UBOT', text: 'intro\n#5' }
	];
	const { run, report } = makeRun(['C1'], { C1: messages });
	const state: QaSyncState = { version: 1, since: '50.0', threads: {} };

	const result = await discoverQaThreads(run, state, '0.0');

	expect(result).toEqual([]);
	expect(report.warnings).toEqual([]);
	expect(state.threads).toEqual({});
	record('ignores-non-qa', [
		{
			name: 'other author, no heading marker and heading on a later line are skipped',
			input: { channels: ['C1'], messages },
			output: result
		}
	]);
});

test('A heading that disagrees with the linked issues is skipped with a warning', async () => {
	const ambiguous: QaSlackMessage = {
		ts: '100.1',
		user: 'UBOT',
		text: '#5 Logo\n<https://github.com/acme/app/issues/7|a> https://github.com/acme/app/issues/8'
	};
	const { run, report } = makeRun(['C1'], { C1: [ambiguous] });
	const state: QaSyncState = { version: 1, since: '50.0', threads: {} };

	const result = await discoverQaThreads(run, state, '10.0');

	expect(result).toEqual([]);
	expect(report.warnings).toEqual(['Skipped C1:100.1: heading #5 links issue(s) 7, 8.']);
	expect(state.threads).toEqual({});
	record('ambiguous-warns', [
		{
			name: 'heading #5 with links to issues 7 and 8 is skipped',
			input: { channels: ['C1'], parent: ambiguous },
			output: { result, warnings: report.warnings }
		}
	]);
});

test('All channels are read in configured order', async () => {
	const botParent: QaSlackMessage = { ts: '200.1', botId: 'UBOT', text: '*Staging QA · #6 Logo*' };
	const { run, history } = makeRun(['C1', 'C2'], { C1: [qaParent], C2: [botParent] });
	const state: QaSyncState = { version: 1, since: '50.0', threads: {} };

	const result = await discoverQaThreads(run, state, '10.0');

	expect(history.mock.calls.map(([channel]) => channel)).toEqual(['C1', 'C2']);
	expect(result.map(({ thread }) => thread.channel)).toEqual(['C1', 'C2']);
	expect(Object.keys(state.threads)).toEqual(['C1:100.1', 'C2:200.1']);
	record('channels-in-order', [
		{
			name: 'C1 then C2, each with one QA parent',
			input: { channels: ['C1', 'C2'], parents: { C1: qaParent, C2: botParent } },
			output: result
		}
	]);
});
