import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubChessBoard from '../../src/components/projects-sessions/hub-home/HubChessBoard.svelte';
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

describe('HubSendCard rendered states', () => {
	test('draft shows channel, recipient, account, text and the tap hint', () => {
		const html = drawCard(draftOf());
		expect(html).toContain('iMessage to Dad');
		expect(html).toContain('From your iMessage');
		expect(html).toContain('Bring the old chess clock.');
		expect(html).toContain('Tap the text to change it');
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

describe('HubSendCard sending and chess', () => {
	test('sending disables the controls and shows Sending…', () => {
		const html = drawCard(draftOf({ delivery: 'sending' }));
		expect(html).toContain('Sending…');
		expect(html).toMatch(/<button[^>]*disabled/);
	});
});

test('personal chat renders one board only for the agent who owns the position', () => {
	const chat = (agentId: string, legalMoves?: readonly string[]) =>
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
					fen: fenAfterBf5,
					lastMove: { from: 'c8', to: 'f5', san: 'Bf5' },
					legalMoves
				},
				drafts: [],
				onSendMessage: noop,
				onOpenDetail: noop,
				onClose: noop,
				draftActions: { send: noop, discard: noop, edit: noop }
			}
		}).body;
	const html = chat('dad');
	expect(html.match(/class="chess-square"/g)).toHaveLength(64);
	expect(html).toContain('Chess board, white to move, after Bf5.');
	expect(html).not.toContain('data-move-san');
	const choices = chat('dad', ['Nc3', 'e5']);
	expect(choices.match(/class="chess-square"/g)).toHaveLength(64);
	expect(choices).toContain('data-move-san="Nc3"');
	expect(choices).not.toContain('data-move-san="e5"');
	const other = chat('other', ['Nc3']);
	expect(other).not.toContain('chess-figure');
	expect(other).not.toContain('data-move-san');
});

describe('HubChessBoard', () => {
	test('parses the FEN into 64 squares with Unicode pieces and marks the last move', () => {
		const html = render(HubChessBoard, {
			props: {
				fen: fenAfterBf5,
				lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' },
				caption: 'Dad played 3…Bf5'
			}
		}).body;
		const squares = html.match(/class="chess-square"/g) ?? [];
		expect(squares).toHaveLength(64);
		const f5 = html.match(/<[a-z-]+[^>]*data-square="f5"[^>]*>[^<]*<\/[a-z-]+>/)?.[0] ?? '';
		expect(f5).toContain('data-highlight="true"');
		expect(f5).toContain('data-piece="black bishop"');
		expect(f5).toContain('♝');
		const c8 = html.match(/<[a-z-]+[^>]*data-square="c8"[^>]*>/)?.[0] ?? '';
		expect(c8).toContain('data-highlight="true"');
		expect(html).toContain('aria-label="Chess board, white to move, after 3…Bf5."');
		expect(html).toContain('Dad played 3…Bf5');
	});

	test('the board renders an 8 by 8 grid of labelled squares', () => {
		const html = render(HubChessBoard, { props: { fen: fenAfterBf5 } }).body;
		const rows = html.match(/data-square="[a-h][1-8]"/g) ?? [];
		expect(rows).toHaveLength(64);
		expect(html).toContain('role="img"');
	});

	test('a malformed FEN shows a text fallback instead of a board', () => {
		expect(parseFen('not a fen')).toBeUndefined();
		const html = render(HubChessBoard, { props: { fen: 'not a fen' } }).body;
		expect(html).toContain('Chess position unavailable.');
		expect(html).not.toContain('class="chess-square"');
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
