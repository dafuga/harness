// @harness-uid u_trkinbox11
import { describe, expect, it } from 'vitest';
import { confirmedWrite } from '../../src/lib/development-tooling/tracker-inbox/trackerInbox';

describe('confirmedWrite', () => {
	const draft = { action: 'answer' as const, id: 'faeksfgmwp', text: '  Yes  ', revision: 'rev-1' };

	it('builds nothing without an explicit confirmation', () => {
		expect(confirmedWrite(draft, false)).toBeNull();
	});

	it('trims the text and carries the reviewed revision for a flag or answer', () => {
		expect(confirmedWrite(draft, true)).toEqual({
			action: 'answer',
			id: 'faeksfgmwp',
			text: 'Yes',
			revision: 'rev-1'
		});
	});

	it('drops the revision for a note and refuses empty or oversized text', () => {
		expect(confirmedWrite({ ...draft, action: 'note' }, true)?.revision).toBeNull();
		expect(confirmedWrite({ ...draft, text: '   ' }, true)).toBeNull();
		expect(confirmedWrite({ ...draft, text: 'é'.repeat(257) }, true)).toBeNull();
		expect(confirmedWrite({ ...draft, text: 'é'.repeat(256) }, true)).not.toBeNull();
	});
});
