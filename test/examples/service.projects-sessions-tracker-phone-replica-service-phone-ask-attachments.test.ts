import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { phoneAskAttachments } from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneAskAttachments';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';

const unitId = 'service.projects-sessions-tracker-phone-replica-service-phone-ask-attachments';
const symbol = 'phoneAskAttachments';

/** Records the cases under a state; its file is named after that state. */
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('Carries a document that fits into the replica row', () => {
	const stored = storedTrackerAttachments([
		{ kind: 'doc', title: 'Plan', markdown: '# Plan\nBody' }
	]);
	const result = phoneAskAttachments(stored);

	expect(result.attachments).toHaveLength(1);
	expect(result.attachments?.[0]).toMatchObject({ kind: 'doc', title: 'Plan' });
	expect(result.attachments?.[0]?.content).toEqual({ markdown: '# Plan\nBody' });
	record('carries-document-that-fits', [
		{
			name: 'a stored plan document within the flag budget is carried as its markdown',
			input: stored,
			output: result
		}
	]);
});

test('Lists a link-only design without content', () => {
	const stored = storedTrackerAttachments([
		{ kind: 'design', title: 'Board', url: 'https://example.com/board' }
	]);
	const result = phoneAskAttachments(stored);

	expect(result.attachments?.[0]).toMatchObject({
		kind: 'design',
		url: 'https://example.com/board'
	});
	expect(result.attachments?.[0]).not.toHaveProperty('content');
	record('lists-link-only-design-without-content', [
		{
			name: 'a design stored as a bare link is listed with its url and no content',
			input: stored,
			output: result
		}
	]);
});

test('Returns no field when there are no readable attachments', () => {
	const empty = phoneAskAttachments({});
	const unreadable = phoneAskAttachments({ attachments: 'not json', attachment_docs: null });

	expect(empty).toEqual({});
	expect(unreadable).toEqual({});
	record('returns-empty-without-attachments', [
		{
			name: 'an item with no attachment fields returns no attachments field',
			input: {},
			output: empty
		},
		{
			name: 'an unparseable attachment listing with no documents returns no attachments field',
			input: { attachments: 'not json', attachment_docs: null },
			output: unreadable
		}
	]);
});
