// @harness-uid u_kw7hf3onif
// Needs-you declared UI states. Split from uiWiringNeedsCommand so each
// file stays within the lint line limit; behaviour is unchanged.

export function needsAnswerStates(): { name: string; when: string; shows: string }[] {
	return [
		{
			name: 'populated',
			when: 'Open ask loaded with title, question and 2 to 4 options',
			shows:
				'Title, question and options grid; Recommended badge on the recommended tile; confirm warning when confirm is present'
		},
		{
			name: 'loading',
			when: 'Open ask is being fetched',
			shows: 'Loading placeholder with choices disabled'
		},
		{
			name: 'empty',
			when: 'Loaded with no open ask',
			shows: 'Empty message and the back link to /needs-you only'
		},
		{
			name: 'error',
			when: 'Load or submission fails',
			shows: 'Error message with retry; entered Other text retained'
		},
		{
			name: 'disabled',
			when: 'Submission pending',
			shows: 'Choice tiles disabled while the answer sends'
		},
		{
			name: 'offline',
			when: 'Network unavailable at submit time',
			shows: 'Offline error; selection and Other text retained for retry'
		},
		{
			name: 'pending approval',
			when: 'Answer tapped but not yet recorded',
			shows: 'Sending announcement; tiles disabled until the receipt settles'
		},
		{
			name: 'other-selected',
			when: 'Other tile tapped',
			shows: 'Free-text modal asks for a different answer before submission'
		}
	];
}

export function needsListStates(): (
	| { name: string; when: string; shows: string }
	| { name: string; notApplicable: string }
)[] {
	return [
		{
			name: 'populated',
			when: 'Open asks loaded',
			shows: 'Compact tiles with title, question and the recommended choice only; no picks or forms'
		},
		{ name: 'loading', when: 'Open asks are being fetched', shows: 'Loading placeholder tiles' },
		{
			name: 'empty',
			when: 'Loaded with no open asks',
			shows: 'Empty message; nothing needs you'
		},
		{ name: 'error', when: 'Load fails', shows: 'Error message with retry' },
		{
			name: 'disabled',
			when: 'Refresh pending',
			shows: 'Tiles shown quiet while the list refreshes'
		},
		{ name: 'offline', when: 'Network unavailable', shows: 'Offline error with retry' },
		{
			name: 'pending approval',
			notApplicable: 'List tiles never submit; answers are sent from the detail view'
		}
	];
}

export function needsOptionChoiceStates(): { name: string; when: string; shows: string }[] {
	return needsAnswerStates().map((state) =>
		state.name === 'empty'
			? {
					name: 'empty',
					when: 'Loaded with no answer options',
					shows: 'Empty message with no option tiles'
				}
			: state
	);
}

/** Deterministic canonical state.reach for HubNeedsYouAnswerPage interactive states. */
export function needsAnswerCanonicalReach(stateName: string): Record<string, unknown> | undefined {
	const key = stateName.toLowerCase().replace(/[^a-z0-9]+/g, '');
	const radio0 = { selector: '[role="radio"]', nth: 0 };
	const submitBtn = { selector: 'button#pg-submit-answer' };
	const confirmBtn = { selector: 'button[data-action="confirmSubmit"]' };
	if (key === 'selected') {
		return {
			clicks: [radio0],
			expectedActionCalls: 0,
			expectDisabledBefore: ['button#pg-submit-answer']
		};
	}
	if (key === 'confirming') {
		return {
			clicks: [radio0, submitBtn],
			expectedActionCalls: 0
		};
	}
	if (key === 'sending') {
		return {
			clicks: [radio0, submitBtn, { ...confirmBtn, doubleClick: true }],
			action: { prop: 'submitAnswer', outcome: 'pending' },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option', 'confirmed']
		};
	}
	if (key === 'sent') {
		return {
			clicks: [radio0, submitBtn, { ...confirmBtn, doubleClick: true }],
			action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { id: 'ans-stub-1', status: 'sent' } },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option', 'confirmed']
		};
	}
	if (key === 'samplesent') {
		return {
			clicks: [radio0, submitBtn, confirmBtn],
			action: { prop: 'submitAnswer', outcome: 'resolves' },
			expectedActionCalls: 0
		};
	}
	if (key === 'failed') {
		return {
			clicks: [radio0, submitBtn, confirmBtn],
			action: { prop: 'submitAnswer', outcome: 'rejects', rejectMessage: 'Could not send answer' },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option', 'confirmed']
		};
	}
	if (key === 'sentdirect' || key === 'sentnoconfirm') {
		return {
			clicks: [radio0, { ...submitBtn, doubleClick: true }],
			action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { id: 'ans-stub-2', status: 'sent' } },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'option']
		};
	}
	return undefined;
}

/** Build prompt hook for the shellcommand Run owner (append in buildInstructions). */
export function needsCommandPromptText(): string {
	return [
		'Needs-you and OptionChoice generation (released Tracker flag data is the only source of choices; never hard-code option labels, sample questions or fixture-specific action props):',
		'- Fields load through verified ReadOpenAsks.read-open-asks (no debug or annotation outlines on the rendered cards, port asks, GET /api/needs-you, asks): title, question, options (flat OpenAskOption[] of 2-4 entries of {label, effect, recommended?}, never loose row.options variants) and confirm (category union: "deploy" | "money" | "secret" | null).',
		'- HubNeedsYouAnswerPage owns ALL interaction state: selected: number | null (starts null) and phase: "idle" | "confirming" | "sending" | "sent" | "failed" (starts "idle"), resetting both whenever ask?.itemId changes. AskAnswerForm is completely stateless with named AskAnswerFormProps { question: string; options: readonly OpenAskOption[]; confirm: "deploy" | "money" | "secret" | null; selected: number | null; disabled: boolean; onSelect: (index: number) => void }.',
		'- Inside AskAnswerForm (and OptionChoice): render {#each options as option, i} with a real <button type="button" role="radio" aria-checked={selected === i} data-action="selectOption" {disabled} onclick={() => onSelect(i)} onkeydown={...}> (arrow keys move selection). Show option.label, option.effect, and a small Recommended badge when option.recommended is true. NEVER bind submitAnswer to option buttons and NEVER pass a click event to submitAnswer.',
		'- ask.confirm is a category ("deploy" | "money" | "secret" | null)—NEVER print the raw category word. Before Submit is clicked (phase === "idle"), show NOTHING for confirm. Only in phase === "confirming", map ask.confirm via a small UI helper (NOT in the data module): "deploy" -> "This starts a deploy. Send this answer?", "money" -> "This spends money. Send this answer?", "secret" -> "This touches a secret. Send this answer?", any unknown non-null category -> "Please confirm this answer.", alongside Confirm (button[data-action="confirmSubmit"]) and Cancel (button[data-action="cancelConfirm"]).',
		'- Submit button (button#pg-submit-answer): disabled while selected === null || phase === "sending" || phase === "sent". When ask.confirm is set: first click enters phase="confirming" (0 calls to submitAnswer); Confirm calls submit. Without ask.confirm (null): first click submits directly. Guard against double clicks (at most 1 call). When sampleMode is true: do NOT call submitAnswer (0 calls) and show "Sample mode: nothing was sent." plus link back to /needs-you (never "Answer sent"). In live mode (sampleMode false/omitted): while sending, button text "Sending..." disabled; when submitAnswer returns status "queued", show "Answer queued" + link back to /needs-you; when status "sent" (or void), show "Answer sent" + link back to /needs-you; when status "refused" or "unconfirmed" or rejected, enter phase="failed", keep selection, show readable reason (already answered, question closed, question changed, or fallback error) and active "Try again" button.',
		'- Submit through verified SubmitAnswer.submit-answer (port choice, inputs ask, choice, answerId) to POST /api/hub-home/chat following needsAnswerClient.ts (HomeChatInput kind "answer", id=answerId): choice is {option, confirmed?} (confirmed: true required when ask.confirm is set) or {text} (1-2000 trimmed chars for Other, no option or confirmed). Never bind legacy NeedsYouAnswerFactory, OptionChoiceFactory, GET /api/tracker-overview or per-sample steps.',
		'- List tiles (HubNeedsYouListPage) are compact summaries only: ask title and question plus the recommended option label and effect. No buttons, picks, inputs or forms inside list tiles; answering happens in the detail view.'
	].join('\n');
}
