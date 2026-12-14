// @harness-uid u_kw7hf3onif
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

const CARD_COMP = 'packages/reports/src/built/components/DraftReplyCard.svelte';

export function isDraftReplyCardTarget(target: string): boolean {
	return /^DraftReplyCard$/i.test(target.trim());
}

const makeDraft = (over: Record<string, unknown> = {}) => ({
	id: '11111111-1111-4111-8111-111111111111',
	revision: 2,
	canSend: true,
	status: 'draft',
	delivery: 'idle',
	message: {
		channel: 'gmail',
		account: 'sam@example.com',
		to: ['alex@example.com'],
		cc: [],
		subject: 'Re: Q4 launch checklist',
		body: 'Hi Alex,\nThursday 09:00 Lisbon works on our side. Ready to proceed with the DNS cutover.',
		thread: { label: 'Q4 launch checklist', url: 'https://example.com/threads/1' }
	},
	receipt: null,
	reason: '',
	...over
});

const INCOMING_GMAIL = {
	from: 'Alex Rivera <alex@example.com>',
	channel: 'Gmail',
	subject: 'Re: Q4 launch checklist',
	excerpt: 'Can you confirm the release window for Thursday morning so we can lock the DNS cutover?'
};

const LONG_BODY =
	'Hi Alex,\nHere is the full summary of the device-connection migration: 1) Every page reads one operation over the encrypted Mac link with zero cloud plaintext snapshot; 2) Drafts keep numeric revisions so stale sends are always refused; 3) Smoke checks run across desktop, tablet, and phone before release.';

function cardProps(over: Record<string, unknown> = {}) {
	return {
		[CARD_COMP]: {
			draft: makeDraft(),
			incomingSummary: INCOMING_GMAIL,
			changedNotice: null,
			loading: false,
			loadError: null,
			...over
		}
	};
}

export function draftReplyCardDefaultBindings(comp = CARD_COMP): BindingLike[] {
	const local = (kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
		kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
		module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
	});
	return [
		local('field', 'article.outgoing-card', 'Outgoing draft record (ReadDrafts)', 'draft', 'read-drafts'),
		local('field', 'div.outgoing-incoming', 'Incoming message summary', 'incomingSummary', 'incoming-summary'),
		local('field', 'p.outgoing-notice[data-kind="changed"]', 'Changed elsewhere conflict notice', 'changedNotice', 'changed-notice'),
		local('field', 'div.outgoing-status[data-status="loading"]', 'Loading flag', 'loading', 'draft-status'),
		local('field', 'div.outgoing-status[data-status="error"]', 'Load error', 'loadError', 'draft-status'),
		local('action', 'button.outgoing-primary', 'Send draft (SendDraft with id+revision)', 'sendDraft', 'send-draft'),
		local('action', 'button.outgoing-edit', 'Edit draft (EditDraft)', 'editDraft', 'edit-draft'),
		local('action', 'button.outgoing-discard', 'Discard draft (DiscardDraft with id+revision)', 'discardDraft', 'discard-draft')
	];
}

export function draftReplyCardSlotMap(comp = CARD_COMP): ComponentSlotMap {
	return {
		component: comp,
		containerSelector: 'article.outgoing-card',
		slots: [
			{ selector: 'header.outgoing-header', kind: 'meta', label: 'Channel, account, and delivery status pill', source: 'draft.status' },
			{ selector: 'div.outgoing-incoming', kind: 'body', label: 'Incoming summary (from, channel, subject, 1-2 lines)', source: 'incomingSummary.excerpt' },
			{ selector: 'p.outgoing-body', kind: 'body', label: 'Shortened drafted reply (no text field in card)', source: 'draft.message.body' },
			{ selector: 'p.outgoing-notice', kind: 'meta', label: 'Failure/unconfirmed/changed/connector notice', source: 'changedNotice', optional: true }
		]
	};
}

export function draftReplyCardStates(): StateLike[] {
	const pop = cardProps();
	return [
		{ name: 'populated', when: 'Ready draft with incoming summary, shortened reply, and one-tap Send / Edit / Discard (no text field)', shows: 'Shows From/channel/subject/excerpt, drafted reply, and 44px Send/Edit/Discard buttons; double tap sends at most once with exact id+revision', fixtureProps: pop },
		{ name: 'sending', when: 'Draft delivery is in flight (delivery === "sending")', shows: 'Sending pill, Send/Discard/Edit disabled, double tap blocked', fixtureProps: cardProps({ draft: makeDraft({ delivery: 'sending' }) }) },
		{ name: 'sent', when: 'Draft was sent (status === "sent") with receipt link', shows: 'Sent green pill, View receipt link, NO Undo promise after sending, action buttons hidden', fixtureProps: cardProps({ draft: makeDraft({ status: 'sent', receipt: { url: 'https://example.com/receipt/1' } }) }) },
		{ name: 'sendFailed', when: 'Provider rejected delivery (delivery === "failed")', shows: 'Red Delivery failed pill, plain reason, Retry send / Edit / Discard buttons', fixtureProps: cardProps({ draft: makeDraft({ delivery: 'failed', reason: 'The provider rejected this request (temporary rate limit). Nothing was sent.' }) }) },
		{ name: 'unconfirmed', when: 'Delivery outcome is uncertain (delivery === "unconfirmed")', shows: 'Amber Delivery unconfirmed pill, notice to check sending service, retry/send locked so it NEVER sends again by itself', fixtureProps: cardProps({ draft: makeDraft({ delivery: 'unconfirmed' }) }) },
		{ name: 'discarded', when: 'Draft was discarded (status === "discarded")', shows: 'Neutral Discarded pill, terminal card preserved with no action buttons', fixtureProps: cardProps({ draft: makeDraft({ status: 'discarded' }) }) },
		{ name: 'changedElsewhere', when: 'Server returned 409 because a newer revision exists', shows: 'Amber Updated notice showing newer revision text before allowing Send, never auto-sends', fixtureProps: cardProps({ draft: makeDraft({ revision: 3, message: { ...makeDraft().message, body: 'Hi Alex,\nUpdated: let us move the cutover to Friday 10:00 Lisbon.' } }), changedNotice: 'This draft changed elsewhere (rev 2 → rev 3). Review the updated text before tapping Send.' }) },
		{ name: 'longText', when: 'Drafted reply exceeds 200 chars / 4 lines', shows: 'Collapsed preview with Show more details disclosure; NO text field in card', fixtureProps: cardProps({ draft: makeDraft({ message: { ...makeDraft().message, body: LONG_BODY } }) }) },
		{ name: 'connectorMissing', when: 'Sending account is unavailable (canSend === false)', shows: 'Notice "This sending account is unavailable." and Send button disabled while Edit/Discard remain active', fixtureProps: cardProps({ draft: makeDraft({ canSend: false }) }) },
		{ name: 'empty', when: 'No draft record supplied (draft === null)', shows: 'Calm empty notice "No draft to review."', fixtureProps: cardProps({ draft: null, incomingSummary: null }) },
		{ name: 'loading', when: 'loading prop is true while ReadDrafts fetches', shows: 'Calm loading notice "Loading draft…"', fixtureProps: cardProps({ loading: true }) },
		{ name: 'error', when: 'loadError carries a load failure message', shows: 'Visible error notice with plain wording', fixtureProps: cardProps({ loadError: 'Could not load this draft right now.' }) },
		{ name: 'disabled', notApplicable: 'Unavailable sending connector is covered by connectorMissing.' },
		{ name: 'offline', notApplicable: 'Offline connectivity is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Draft send confirmation is the explicit Send tap on the ready state.' }
	];
}

export function normalizeDraftReplyCardPlan<T extends NormalizablePlan>(plan: T): { changed: boolean } {
	if (!isDraftReplyCardTarget(plan.target)) return { changed: false };
	const canonStates = draftReplyCardStates();
	const statesChanged = JSON.stringify(plan.states) !== JSON.stringify(canonStates);
	if (statesChanged) plan.states = canonStates;
	return { changed: statesChanged };
}
