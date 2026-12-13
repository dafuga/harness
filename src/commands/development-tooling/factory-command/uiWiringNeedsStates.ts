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
			shows: 'Empty message; nothing needs Daniel'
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

/** Build prompt hook for the shellcommand Run owner (append in buildInstructions). */
export function needsCommandPromptText(): string {
	return [
		'Needs-you and OptionChoice generation (released Tracker flag data is the only source of choices; never hard-code option labels, sample questions or fixture-specific action props):',
		'- Fields load through verified ReadOpenAsks.read-open-asks (no debug or annotation outlines on the rendered cards, port asks, GET /api/needs-you, asks): title, question, options (2-4 entries of {label, effect, recommended?}) and confirm (deploy, money or secret when present).',
		'- Answer page and OptionChoice component: render {#each options as option} tiles in a compact grid (equal columns on desktop and tablet, one per row on phone). Show option.label and option.effect on each tile and a small Recommended badge when option.recommended is true. Stamp the single submitAnswer action once inside the each block (data-action="submitAnswer" onclick={submitAnswer}); never add fixture-specific or per-option action props.',
		'- When confirm is present show its warning before submitting ({#if confirm} with the confirm value shown); send confirmed: true only after Daniel confirms a deploy, money or secret decision.',
		'- Submit through verified SubmitAnswer.submit-answer (port choice, inputs ask, choice, answerId) to POST /api/hub-home/chat following needsAnswerClient.ts (HomeChatInput kind "answer", id=answerId): choice is {option, confirmed?} for a 1-based option (text from trimmed option label, confirmed: true required when ask.confirm is set) or {text} (1-2000 trimmed chars for Other, no option or confirmed). Never bind legacy NeedsYouAnswerFactory, OptionChoiceFactory, GET /api/tracker-overview or per-sample steps.',
		'- List tiles (HubNeedsYouListPage) are compact summaries only: ask title and question plus the recommended option label and effect. No buttons, picks, inputs or forms inside list tiles; answering happens in the detail view.'
	].join('\n');
}
