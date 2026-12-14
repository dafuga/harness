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
			shows: 'Question, option buttons with effects, Recommended badge and Other reply'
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
			when: 'An option is selected',
			shows: 'Choice by name with Confirm and Cancel inside the same card'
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
	const otherTile = { selector: 'button[data-action="selectOther"]' };
	const freeText = 'textarea#ny-free-text';
	if (key === 'otheropen') return { clicks: [otherTile], expectDisabledBefore: ['button#pg-submit-answer'], expectedActionCalls: 0 };
	if (key === 'othertyped') {
		return {
			clicks: [otherTile, { selector: freeText, fill: 'Proceed with the canary rollout first' }],
			expectDisabledBefore: ['button#pg-submit-answer'],
			expectedActionCalls: 0,
			expectValuesAfter: [{ selector: freeText, value: 'Proceed with the canary rollout first' }]
		};
	}
	if (key === 'otherconfirming') return { clicks: [otherTile, { selector: freeText, fill: 'Deploy to staging first' }, submitBtn], expectedActionCalls: 0 };
	if (key === 'othersent') {
		return {
			clicks: [otherTile, { selector: freeText, fill: 'Schedule for 10:00 tomorrow' }, { ...submitBtn, doubleClick: true }],
			action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { id: 'ans-stub-other', status: 'sent' } },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'text']
		};
	}
	if (key === 'requestchanges') {
		return {
			clicks: [{ selector: '[role="radio"]', nth: 1 }, { selector: freeText, fill: 'Fix the phone spacing on the header' }, { ...submitBtn, doubleClick: true }],
			action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { id: 'ans-stub-rc', status: 'sent' } },
			expectedActionCalls: 1,
			expectedPayloadKeys: ['itemId', 'text']
		};
	}
	return undefined;
}

/** Build prompt hook for the shellcommand Run owner (append in buildInstructions). */
export function needsCommandPromptText(): string {
	return [
		'Needs-you and OptionChoice generation (released Tracker flag data is the only source of choices; never hard-code option labels, sample questions or fixture-specific action props):',
		'- Fields load through verified ReadOpenAsks.read-open-asks (no debug or annotation outlines on the rendered cards, port asks, GET /api/needs-you, asks): title, question, options (flat OpenAskOption[] of 2-4 entries of {label, effect, recommended?}, never loose row.options variants) and confirm (category union: "deploy" | "money" | "secret" | null).',
		'- HubNeedsYouAnswerPage owns interaction state: selected: number | null (starts null), freeText: string (starts ""), focusFreeText: boolean (starts false), and phase: "idle" | "confirming" | "sending" | "sent" | "failed" (starts "idle"), resetting all whenever ask?.itemId changes. AskAnswerForm is reusable on both HubNeedsYouAnswerPage and TasksBoard drawer (no page heading inside, width: 100% from parent) with binding AskAnswerFormProps: { question: string; options: readonly OpenAskOption[]; confirm: "deploy" | "money" | "secret" | null; selected: number | null; disabled: boolean; onSelect: (index: number) => void; freeText?: string; onFreeTextChange?: (text: string) => void; focusFreeText?: boolean; phase?: "idle" | "confirming" | "sending" | "sent" | "failed"; onSubmit?: () => void; onConfirm?: () => void; onCancelConfirm?: () => void }.',
		'- Inside AskAnswerForm: use ONLY app tokens (--hx-*, cream page bg, chosen option and Recommended badge in gold, no blue except links; back arrow "←", never "<-"). Lay out options as a 2-column grid from 640px form width (container-type: inline-size; @container (min-width: 640px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }), 1 column on phone; tiles grow to fit content with equal height per row (no fixed height, no empty bottom space on "Other / reply"); order recommended option first with its Recommended badge; add "Other / reply" (button[data-action="selectOther"]) at the end. Render each option as <button type="button" role="radio" aria-checked={selected === i} data-action="selectOption" {disabled} onclick={() => onSelect(i)} onkeydown={...}>. Render clickable http/https links via import { linkSegments } from "$reports/utils/strings/linkSegments" (<a href={seg.href} target="_blank" rel="noopener noreferrer"> with overflow-wrap: anywhere); clicking a link inside an option opens the link and MUST NOT select the option (keep links outside <button>).',
		'- AskAnswerForm contains the single Send button (button#pg-submit-answer) and the confirm step (div#ny-confirm + button[data-action="confirmSubmit"] + button[data-action="cancelConfirm"]) so the confirm box never stands without its buttons; on phone Submit, Confirm and Cancel are each at least 44px high. Clicking "Other / reply" opens textarea#ny-free-text with label "Your answer"; selecting "Request changes" opens textarea#ny-free-text with label "What should change?" (1-2000 trimmed chars, counter shown from 1800 chars). Choosing a normal option clears freeText; choosing "Other / reply" clears selected. Send is disabled while (selected === null && !freeText.trim()) or ("Request changes" is selected && !freeText.trim()) or phase === "sending" or phase === "sent".',
		'- ask.confirm is a category ("deploy" | "money" | "secret" | null)—NEVER print the raw category word. Before Submit is clicked (phase === "idle"), show NOTHING for confirm. Only in phase === "confirming" (for both option and free-text answers), map ask.confirm via a small UI helper: "deploy" -> "This starts a deploy. Send this answer?", "money" -> "This spends money. Send this answer?", "secret" -> "This touches a secret. Send this answer?", any unknown non-null -> "Please confirm this answer.", with Confirm (gold primary) and Cancel (quiet white) and button#pg-submit-answer hidden.',
		'- Submit through verified SubmitAnswer.submit-answer (POST /api/hub-home/chat, kind "answer"): send { itemId, option, ...(ask.confirm ? { confirmed: true } : {}) } for a normal option, or { itemId, text: trimmed, ...(ask.confirm ? { confirmed: true } : {}) } for Other/reply (no option), or { itemId, text: "Request changes\\n" + trimmed, ...(ask.confirm ? { confirmed: true } : {}) } for Request changes (no option). NEVER send confirmed: false. Guard against double clicks (at most 1 call). In sampleMode === true: 0 submitAnswer calls and show "Sample mode: nothing was sent." + "Back to Needs you" on a separate line (8px gap). In live mode: sending -> "Sending..." disabled; queued -> "Answer queued"; sent/void -> "Answer sent"; refused/unconfirmed/rejected -> phase="failed", keep choice/text, readable reason, active "Try again".',
		'- In list tiles use {#each options as option, index} for 2–4 buttons with label, one-line effect and Recommended marker. Only Other reply links to the detail page. No whole-card link, inputs or forms. Show a named choice, Confirm and Cancel inline. Only a fresh Confirm invokes submitAnswer. Use {option, confirmed?} or detail-only {text} through the wrapper that owns answerId, never call needsAnswerClient.ts directly. Sensitive questions allow options only.'
	].join('\n');
}
