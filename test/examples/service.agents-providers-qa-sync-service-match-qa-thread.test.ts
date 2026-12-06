import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { matchQaThread } from '../../src/services/agents-providers/qa-sync-service/matchQaThread';
import type { QaSlackMessage, QaSyncConfig } from '../../src/core/agents-providers/qaSync.types';

const unitId = 'service.agents-providers-qa-sync-service-match-qa-thread';
const symbol = 'matchQaThread';
const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);

const config = {
	threads: { authors: ['U1', 'B9'], headingMarker: 'QA #' },
	github: { owner: 'acme', repo: 'web.app' }
} as QaSyncConfig;

test("Matches a configured author's heading that names an issue", () => {
	const byUser: QaSlackMessage = {
		ts: '1',
		text: 'QA #123 login\nsee https://github.com/acme/web.app/issues/123',
		user: 'U1'
	};
	const byBot: QaSlackMessage = { ts: '2', text: 'QA #7', botId: 'B9' };
	const userMatch = matchQaThread(byUser, config);
	const botMatch = matchQaThread(byBot, config);

	expect(userMatch).toEqual({ kind: 'qa', issue: 123 });
	expect(botMatch).toEqual({ kind: 'qa', issue: 7 });
	record('configured-author-heading-is-qa-thread', [
		{
			name: 'a configured Slack user whose heading names issue 123 with a matching issue link is a QA thread',
			input: { parent: byUser, config },
			output: userMatch
		},
		{
			name: 'a configured bot id whose heading names issue 7 is a QA thread',
			input: { parent: byBot, config },
			output: botMatch
		}
	]);
});

test('Reports a thread whose links name other issues as ambiguous', () => {
	const parent: QaSlackMessage = {
		ts: '3',
		text: 'QA #123 login\nhttps://github.com/acme/web.app/issues/456',
		user: 'U1'
	};
	const match = matchQaThread(parent, config);

	expect(match).toEqual({ kind: 'ambiguous', issue: 123, linked: [456] });
	record('links-to-other-issues-are-ambiguous', [
		{
			name: 'a heading naming issue 123 with a link only to issue 456 is ambiguous',
			input: { parent, config },
			output: match
		}
	]);
});

test('Treats other authors and headings without an issue as other', () => {
	const otherAuthor: QaSlackMessage = { ts: '4', text: 'QA #123', user: 'U2' };
	const markerNotFirst: QaSlackMessage = { ts: '5', text: 'Release notes\nQA #123', user: 'U1' };
	const noNumber: QaSlackMessage = { ts: '6', text: 'QA #abc', user: 'U1' };
	const authorMatch = matchQaThread(otherAuthor, config);
	const markerMatch = matchQaThread(markerNotFirst, config);
	const numberMatch = matchQaThread(noNumber, config);

	expect(authorMatch).toEqual({ kind: 'other' });
	expect(markerMatch).toEqual({ kind: 'other' });
	expect(numberMatch).toEqual({ kind: 'other' });
	record('other-author-or-heading-is-other', [
		{
			name: 'a heading from an author outside the configured list is other',
			input: { parent: otherAuthor, config },
			output: authorMatch
		},
		{
			name: 'a configured author whose marker is not on the first line is other',
			input: { parent: markerNotFirst, config },
			output: markerMatch
		},
		{
			name: 'a configured author whose marker is followed by no issue number is other',
			input: { parent: noNumber, config },
			output: numberMatch
		}
	]);
});
