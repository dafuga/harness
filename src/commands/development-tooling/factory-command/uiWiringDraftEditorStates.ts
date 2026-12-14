// @harness-uid u_kw7hf3onif
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

const ED_COMP = 'packages/reports/src/built/components/DraftEditor.svelte';

export function isDraftEditorTarget(target: string): boolean {
	return /^DraftEditor$/i.test(target.trim());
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
		cc: ['jordan@example.com'],
		bcc: ['ops-log@example.com'],
		subject: 'Re: Q4 launch checklist',
		body: 'Hi Alex,\nThursday 09:00 Lisbon works on our side. Ready to proceed with the DNS cutover.',
		thread: { label: 'Q4 launch checklist', url: 'https://example.com/threads/1' }
	},
	...over
});

function editorProps(over: Record<string, unknown> = {}) {
	return {
		[ED_COMP]: {
			draft: makeDraft(),
			unsavedChanges: false,
			conflictError: null,
			preservedText: null,
			newRecipients: [],
			loading: false,
			loadError: null,
			...over
		}
	};
}

export function draftEditorDefaultBindings(comp = ED_COMP): BindingLike[] {
	const local = (kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
		kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
		module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
	});
	return [
		local('field', 'section.draft-ed', 'Outgoing draft being edited', 'draft', 'edit-draft-data'),
		local('field', 'section.draft-ed[data-unsaved]', 'Unsaved changes flag', 'unsavedChanges', 'unsaved-changes'),
		local('field', 'div.ed-banner--err', 'Revision conflict or save error', 'conflictError', 'conflict-error'),
		local('field', 'div.ed-preserved', 'Preserved user text on conflict', 'preservedText', 'preserved-text'),
		local('field', 'p.ed-quiet-recipient', 'Added recipients not in original thread', 'newRecipients', 'new-recipients'),
		local('field', 'div.ed-status[data-status="loading"]', 'Loading flag', 'loading', 'editor-status'),
		local('field', 'div.ed-status[data-status="error"]', 'Load error', 'loadError', 'editor-status'),
		local('action', 'button.ed-btn--save', 'Save draft (EditDraft with id+revision)', 'saveDraft', 'edit-draft'),
		local('action', 'button.ed-btn--send', 'Send draft (saves first if unsaved, then SendDraft)', 'sendDraft', 'send-draft'),
		local('action', 'button.ed-btn--show-latest', 'Show latest text on conflict', 'showLatestText', 'show-latest'),
		local('action', 'button.ed-btn--keep-mine', 'Keep my text on latest revision', 'keepMyText', 'keep-my-text'),
		local('action', 'button.ed-add-cc', 'Reveal Cc and Bcc fields', 'toggleCcBcc', 'toggle-cc-bcc'),
		local('action', 'button.ed-btn--keep-editing', 'Keep editing unsaved draft', 'keepEditing', 'keep-editing'),
		local('action', 'button.ed-btn--cancel', 'Cancel editing', 'cancelEdit', 'cancel-edit'),
		local('action', 'button.ed-close', 'Close editor', 'close', 'close-editor')
	];
}

export function draftEditorSlotMap(comp = ED_COMP): ComponentSlotMap {
	return {
		component: comp,
		containerSelector: 'section.draft-ed',
		slots: [
			{ selector: 'div.ed-context', kind: 'meta', label: 'Channel, sending account, and optional thread link', source: 'draft.message.channel' },
			{ selector: 'textarea.ed-textarea', kind: 'body', label: 'Plain-text reply body (page font; full-screen on phone)', source: 'draft.message.body' },
			{ selector: 'span.ed-dirty-pill', kind: 'badge', label: 'Unsaved changes indicator', source: 'unsavedChanges', optional: true },
			{ selector: 'div.ed-banner--err', kind: 'meta', label: '409 revision conflict or save error notice', source: 'conflictError', optional: true }
		]
	};
}

export function draftEditorStates(): StateLike[] {
	const pop = editorProps();
	return [
		{ name: 'populated', when: 'Gmail draft open with To, Cc, Bcc, Subject, In reply to link, Message, Save / Send / Cancel', shows: 'Shows To, Cc, Bcc (always visible when present; otherwise "Add Cc/Bcc"), "In reply to <subject>" link, Message, 44px Save/Send/Cancel; full screen on phone', fixtureProps: pop },
		{ name: 'slackChannel', when: 'Non-gmail draft (Slack) hides Cc, Bcc, and Subject per outgoingDraftInput.ts', shows: 'Shows Channel/Recipient and Message only (no Cc/Bcc/Subject); Save / Send / Cancel active', fixtureProps: editorProps({ draft: makeDraft({ message: { channel: 'slack', account: 'Example Workspace', to: ['#release-ops'], cc: [], bcc: [], body: 'Smoke checks are green across all pins.' } }) }) },
		{ name: 'unsavedChanges', when: 'User has unsaved edits in recipient or body', shows: 'Shows Unsaved changes pill; "Save and send" saves first then sends exact saved revision (if save fails, nothing is sent)', fixtureProps: editorProps({ unsavedChanges: true }) },
		{ name: 'confirmDiscard', when: 'User taps Cancel or Close while unsavedChanges is true', shows: 'Prompts "Keep editing" / "Discard changes" while keeping "Save and send" visible in sticky footer', fixtureProps: editorProps({ unsavedChanges: true }), reach: { clicks: [{ selector: 'button.ed-btn--cancel' }] } },
		{ name: 'changedRecipient', when: 'To/Cc include a recipient not in the original conversation (no Cc/Bcc yet)', shows: 'Shows "Add Cc/Bcc" button and quiet line "New recipient: new-person@example.com" directly above Send', fixtureProps: editorProps({ draft: makeDraft({ message: { ...makeDraft().message, cc: [], bcc: [] } }), newRecipients: ['new-person@example.com'] }) },
		{ name: 'saving', when: 'EditDraft save is in flight', shows: 'Inputs and Save/Send disabled ("Saving…") to prevent double submit', fixtureProps: editorProps({ unsavedChanges: true, draft: makeDraft({ delivery: 'sending' }) }) },
		{ name: 'sending', when: 'SendDraft is in flight', shows: 'Inputs and Save/Send disabled ("Sending…") to prevent double submit', fixtureProps: editorProps({ draft: makeDraft({ delivery: 'sending' }) }) },
		{ name: 'sendFailed', when: 'Provider rejected delivery from editor', shows: 'Red error banner with Retry send; text preserved', fixtureProps: editorProps({ draft: makeDraft({ delivery: 'failed', reason: 'The provider rejected this request. Nothing was sent.' }) }) },
		{ name: 'unconfirmed', when: 'Delivery outcome is uncertain', shows: '"It may have been sent. Check Telegram before you send it again." with Save/Send locked', fixtureProps: editorProps({ draft: makeDraft({ delivery: 'unconfirmed', message: { ...makeDraft().message, channel: 'telegram', account: '@sam_example', to: ['@taylor_example'], cc: [] } }) }) },
		{ name: 'recipientMissing', when: 'Recipient field is empty', shows: 'Send disabled with plain reason "Add at least one recipient before sending."', fixtureProps: editorProps({ draft: makeDraft({ message: { ...makeDraft().message, to: [] } }) }) },
		{ name: 'connectorMissing', when: 'Sending account is unavailable (canSend === false)', shows: 'Send disabled with plain reason "This sending account is unavailable."', fixtureProps: editorProps({ draft: makeDraft({ canSend: false }) }) },
		{ name: 'longText', when: 'Long multi-paragraph reply open in full editor/reader view', shows: 'Message box grows with the text so all paragraphs are visible; dialog scrolls while sticky footer buttons stay visible', fixtureProps: editorProps({ draft: makeDraft({ message: { ...makeDraft().message, cc: [], bcc: [], body: 'Hi Alex,\nHere is the full summary of the device-connection migration:\n1) One operation per read.\n2) Numeric revision conflict protection.\n3) Full desktop/tablet/phone checks.' } }) }) },
		{ name: 'changedElsewhere', when: 'Server returned 409 because a newer version exists', shows: 'Conflict banner with "Show latest text", "Keep my text", and Daniel\'s own text preserved below so nothing is lost', fixtureProps: editorProps({ conflictError: 'This draft was changed elsewhere. Your text is kept below.', preservedText: 'Hi Alex, the updated launch window works on our side.' }) },
		{ name: 'escapeCloses', when: 'User presses Escape on clean editor', shows: 'Closes editor and returns focus to opener button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.ed-close', press: 'Escape' }], action: { prop: 'close', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'empty', when: 'No draft record supplied (draft === null)', shows: 'Calm empty notice "No draft open."', fixtureProps: editorProps({ draft: null }) },
		{ name: 'loading', when: 'loading prop is true', shows: 'Calm loading notice "Loading draft editor…"', fixtureProps: editorProps({ loading: true }) },
		{ name: 'error', when: 'loadError carries a load failure message', shows: 'Visible error notice with plain wording', fixtureProps: editorProps({ loadError: 'Could not load this draft for editing.' }) },
		{ name: 'disabled', notApplicable: 'Unavailable sending connector disables Send in DraftReplyCard and DraftEditor.' },
		{ name: 'offline', notApplicable: 'Offline connectivity is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Draft confirmation is the explicit Send tap.' }
	];
}

export function normalizeDraftEditorPlan<T extends NormalizablePlan>(plan: T): { changed: boolean } {
	if (!isDraftEditorTarget(plan.target)) return { changed: false };
	const canonStates = draftEditorStates();
	const statesChanged = JSON.stringify(plan.states) !== JSON.stringify(canonStates);
	if (statesChanged) plan.states = canonStates;
	return { changed: statesChanged };
}
