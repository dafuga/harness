import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import DraftCard from '../../src/components/projects-sessions/hub-home/DraftCard.svelte';
import type { HomeOutgoingDraft } from '../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';

const noop = async () => undefined;

function draftOf(overrides: Partial<HomeOutgoingDraft> = {}): HomeOutgoingDraft {
	return {
		id: 'draft-1',
		revision: 1,
		status: 'draft',
		delivery: 'idle',
		message: {
			channel: 'slack',
			account: 'Work Slack',
			to: ['#releases'],
			cc: [],
			body: 'Ready to ship build 42.'
		},
		...overrides
	};
}

describe('DraftCard shared contract', () => {
	test('renders channel, recipient, text, Copy, Discard, and Send for any channel', () => {
		const html = render(DraftCard, {
			props: { draft: draftOf(), send: noop, discard: noop, edit: noop }
		}).body;
		expect(html).toContain('data-part="DraftCard"');
		expect(html).toContain('data-harness-component="draft-card"');
		expect(html).toContain('Slack to #releases');
		expect(html).toContain('Ready to ship build 42.');
		expect(html).toContain('data-action="copy"');
		expect(html).toContain('>Copy<');
		expect(html).toContain('>Discard<');
		expect(html).toContain('>Send<');
	});

	test('keeps Copy available after a draft is sent and marks editedByUser', () => {
		const html = render(DraftCard, {
			props: {
				draft: draftOf({ status: 'sent' }),
				editedByUser: true,
				send: noop,
				discard: noop
			}
		}).body;
		expect(html).toContain('data-phase="sent"');
		expect(html).toContain('data-action="copy"');
		expect(html).toContain('edited by you');
		expect(html).not.toContain('>Discard<');
		expect(html).not.toContain('>Send<');
	});
});
