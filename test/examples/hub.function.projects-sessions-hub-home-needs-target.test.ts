import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { needsTarget } from '../../packages/hub/src/components/projects-sessions/hubHomeNeedsTarget';
import type { HomeOpenAsk } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';

const ask: HomeOpenAsk = {
	itemId: 'a001',
	agentId: 'worker-1',
	agentName: 'Worker One',
	title: 'Choose a layout',
	question: 'Which layout should open?',
	options: [{ label: 'Grid', effect: 'Show everything.', recommended: true }],
	since: '2026-11-29T10:00:00.000Z'
};

test('Waits when no target has been requested', () => {
	const waiting = needsTarget(null, [], false);
	const waited = needsTarget(null, [], true);
	expect(waiting).toEqual({ kind: 'wait' });
	expect(waited).toEqual({ kind: 'wait' });
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-needs-target',
			symbol: 'needsTarget',
			state: 'waits-when-no-target-has-been-requested',
			evidence: 'examples-cases',
			file: 'waits-when-no-target-has-been-requested.json'
		},
		[
			{
				name: 'null target before waiting',
				input: { needs: null, asks: [], waited: false },
				output: waiting
			},
			{
				name: 'null target after waiting',
				input: { needs: null, asks: [], waited: true },
				output: waited
			}
		]
	);
});

test('Opens a matching ask', () => {
	const actual = needsTarget('a001', [ask], false);
	expect(actual).toEqual({ kind: 'ask', itemId: 'a001' });
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-needs-target',
			symbol: 'needsTarget',
			state: 'opens-a-matching-ask',
			evidence: 'examples-cases',
			file: 'opens-a-matching-ask.json'
		},
		[
			{
				name: 'requested item is present in open asks',
				input: { needs: 'a001', asks: [ask], waited: false },
				output: actual
			}
		]
	);
});

test('Shows the list for a generic notification with asks', () => {
	const actual = needsTarget('all', [ask], false);
	expect(actual).toEqual({ kind: 'list' });
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-needs-target',
			symbol: 'needsTarget',
			state: 'shows-the-list-for-a-generic-notification-with-asks',
			evidence: 'examples-cases',
			file: 'shows-the-list-for-a-generic-notification-with-asks.json'
		},
		[
			{
				name: 'generic notification with an open ask',
				input: { needs: 'all', asks: [ask], waited: false },
				output: actual
			}
		]
	);
});

test('Waits for an unmatched notification then falls back', () => {
	const pending = needsTarget('missing', [ask], false);
	const list = needsTarget('missing', [ask], true);
	const none = needsTarget('missing', [], true);
	expect(pending).toEqual({ kind: 'wait' });
	expect(list).toEqual({ kind: 'list' });
	expect(none).toEqual({ kind: 'none' });
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-needs-target',
			symbol: 'needsTarget',
			state: 'waits-for-an-unmatched-notification-then-falls-back',
			evidence: 'examples-cases',
			file: 'waits-for-an-unmatched-notification-then-falls-back.json'
		},
		[
			{
				name: 'unmatched target before waiting',
				input: { needs: 'missing', asks: [ask], waited: false },
				output: pending
			},
			{
				name: 'unmatched target with asks after waiting',
				input: { needs: 'missing', asks: [ask], waited: true },
				output: list
			},
			{
				name: 'unmatched target with no asks after waiting',
				input: { needs: 'missing', asks: [], waited: true },
				output: none
			}
		]
	);
});
