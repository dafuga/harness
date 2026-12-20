import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubPersonalChatOverlay from '../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import HubSendCard from '../../src/components/projects-sessions/hub-home/HubSendCard.svelte';
import type { HomeOutgoingDraft } from '../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import { parseFen } from '../../src/components/projects-sessions/hub-home/hubChessFen';
import {
	deriveSendCardState,
	initialSendCardLocal,
	verifiedHttpsLink
} from '../../src/components/projects-sessions/hub-home/hubSendCardState';
import type { SendCardLocalState } from '../../src/components/projects-sessions/hub-home/hubSendCardState.types';

// Position after 1.Nf3 d5 2.d4 Nf6 3.c4 Bf5 (black has just played 3...Bf5).
const fenAfterBf5 = 'rn1qkb1r/ppp1pppp/5n2/3p1b2/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq - 1 4';

const noop = async () => undefined;

const localOf = (overrides: Partial<SendCardLocalState> = {}): SendCardLocalState => ({
	...initialSendCardLocal(draftOf()),
	...overrides
});

function draftOf(overrides: Partial<HomeOutgoingDraft> = {}): HomeOutgoingDraft {
	return {
		id: 'draft-1',
		revision: 3,
		status: 'draft',
		delivery: 'idle',
		message: {
			channel: 'imessage',
			account: 'your iMessage',
			to: ['Dad'],
			cc: [],
			body: 'Bring the old chess clock.'
		},
		...overrides
	};
}

const drawCard = (draft: HomeOutgoingDraft) =>
	render(HubSendCard, { props: { draft, send: noop, discard: noop, edit: noop } }).body;

describe('HubSendCard delegates to shared DraftCard', () => {
	test('draft shows channel, recipient, account, text, Copy and the tap hint', () => {
		const html = drawCard(draftOf());
		expect(html).toContain('data-part="DraftCard"');
		expect(html).toContain('iMessage to Dad');
		expect(html).toContain('From your iMessage');
		expect(html).toContain('Bring the old chess clock.');
		expect(html).toContain('Tap the text to change it');
		expect(html).toContain('>Copy<');
		expect(html).toContain('Discard');
		expect(html).toContain('>Send<');
	});
});

describe('HubSendCard receipts', () => {
	test('sent email shows the subject, the Sent email pill and a safe https link', () => {
		const html = drawCard(
			draftOf({
				status: 'sent',
				receipt: { url: 'https://mail.google.com/mail/u/0/#sent/abc' },
				message: {
					channel: 'gmail',
					account: 'you@example.com',
					to: ['Garage Lemaire'],
					cc: [],
					subject: 'Re: Service on 15 December',
					body: '08:30 on the 15th is fine.'
				}
			})
		);
		expect(html).toContain('Subject Re: Service on 15 December');
		expect(html).toContain('Sent email');
		expect(html).toContain('href="https://mail.google.com/mail/u/0/#sent/abc"');
		expect(html).toContain('Open in Gmail');
		expect(html).not.toContain('Discard');
	});

	test('sent email with an http or script receipt link renders no link', () => {
		const html = drawCard(
			draftOf({
				status: 'sent',
				receipt: { url: 'http://example.com/x' },
				message: { ...draftOf().message, channel: 'gmail', body: 'Hello' }
			})
		);
		expect(html).not.toContain('Open in Gmail');
		expect(html).not.toContain('href="http://example.com/x"');
	});

	test('discarded shows nothing was sent', () => {
		const html = drawCard(draftOf({ status: 'discarded' }));
		expect(html).toContain('nothing was sent');
		expect(html).toContain('Discarded');
	});

	test('confirmed failure shows the reason and Try again', () => {
		const html = drawCard(draftOf({ delivery: 'failed', reason: 'your Mac was offline' }));
		expect(html).toContain('Not sent: your Mac was offline. Nothing was delivered.');
		expect(html).toContain('Try again');
	});

	test('unconfirmed delivery shows no retry button', () => {
		const html = drawCard(draftOf({ delivery: 'unconfirmed' }));
		expect(html).not.toContain('Try again');
		expect(html).toContain('will not send it again');
	});
});

describe('HubSendCard sending state', () => {
	test('sending disables the controls and shows Sending…', () => {
		const html = drawCard(draftOf({ delivery: 'sending' }));
		expect(html).toContain('Sending…');
		expect(html).toMatch(/<button[^>]*disabled/);
	});
});

test('personal chat renders a static ImageCard only for the agent who owns the position, with no interactive board', () => {
	const chat = (agentId: string, overrides: { imageUrl?: string; fen?: string } = {}) =>
		render(HubPersonalChatOverlay, {
			props: {
				agent: {
					id: 'dad',
					name: 'Dad',
					area: 'personal',
					status: { label: 'Your move', tone: 'needs' },
					activity: 'Chess',
					followsLabel: 'Dad'
				},
				chess: {
					agentId,
					fen: overrides.fen ?? fenAfterBf5,
					imageUrl: overrides.imageUrl,
					lastMove: { from: 'c8', to: 'f5', san: 'Bf5' }
				},
				drafts: [draftOf()],
				onSendMessage: noop,
				onOpenDetail: noop,
				onClose: noop,
				draftActions: { send: noop, discard: noop, edit: noop }
			}
		}).body;

	const html = chat('dad');
	expect(html).toContain('data-part="ImageCard"');
	expect(html).toContain('data-state="ready"');
	expect(html).toContain('data:image/svg+xml;charset=utf-8,');
	expect(html).toContain('Position after Bf5');
	expect(html).toContain('data-part="DraftCard"');
	expect(html).toContain('data-action="copy"');
	expect(html).not.toContain('chess-square');
	expect(html).not.toContain('data-move-san');
	expect(html).not.toContain('chess-figure');

	const explicit = chat('dad', { imageUrl: 'https://example.com/daily-chess.png' });
	expect(explicit).toContain('src="https://example.com/daily-chess.png"');

	const unavailable = chat('dad', { fen: 'not a fen' });
	expect(unavailable).toContain('data-state="unavailable"');
	expect(unavailable).toContain('Chess position unavailable.');

	const other = chat('other');
	expect(other).not.toContain('data-part="ImageCard"');
	expect(other).not.toContain('data-move-san');
});

describe('parseFen validation', () => {
	test('a malformed FEN returns undefined', () => {
		expect(parseFen('not a fen')).toBeUndefined();
	});
});

describe('Send card email receipts', () => {
	test('sent email shows Sent email and only a verified https receipt link', () => {
		const email = (url?: string) =>
			deriveSendCardState(
				draftOf({
					status: 'sent',
					receipt: url ? { url } : null,
					message: {
						...draftOf().message,
						channel: 'gmail',
						subject: 'Re: Service on 15 December',
						body: 'Hello'
					}
				}),
				localOf()
			);
		expect(email('https://mail.google.com/mail/u/0/#sent/abc').receiptHref).toBe(
			'https://mail.google.com/mail/u/0/#sent/abc'
		);
		expect(email('http://example.com/x').receiptHref).toBeUndefined();
		expect(email('javascript:alert(1)').receiptHref).toBeUndefined();
		expect(email().statusLabel).toBe('Sent email');
	});
});

describe('verifiedHttpsLink', () => {
	test('accepts https only and rejects malformed values', () => {
		expect(verifiedHttpsLink('https://example.com/a')).toBe('https://example.com/a');
		expect(verifiedHttpsLink('http://example.com/a')).toBeUndefined();
		expect(verifiedHttpsLink('not a url')).toBeUndefined();
		expect(verifiedHttpsLink(undefined)).toBeUndefined();
	});
});

test('initial local state keeps the agent draft as the Undo target', () => {
	expect(initialSendCardLocal(draftOf())).toEqual({
		originalBody: 'Bring the old chess clock.',
		focused: false
	});
});
