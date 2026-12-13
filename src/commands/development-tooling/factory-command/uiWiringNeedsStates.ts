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
