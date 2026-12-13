// @harness-uid u_kw7hf3onif
/** States for Hub list pages: same markup for 0, 1 and 9+ rows. */
export function collectionsStates(): { name: string; when: string; shows: string }[] {
	return [
		{
			name: 'populated',
			when: 'Collection loaded',
			shows:
				'Keyed each of every row: 0 rows shows the empty-state line, 1 row one card, 9+ rows scroll inside the list container; count beside the heading'
		},
		{
			name: 'loading',
			when: 'Collection is being fetched',
			shows: 'Quiet placeholder rows in the list container'
		},
		{
			name: 'empty',
			when: 'Loaded with no rows',
			shows: 'Empty-state line instead of a hidden card'
		},
		{ name: 'error', when: 'Load fails', shows: 'Error message with retry' },
		{
			name: 'disabled',
			when: 'Refresh pending',
			shows: 'Rows shown quiet while the list refreshes'
		},
		{ name: 'offline', when: 'Network unavailable', shows: 'Offline error with retry' },
		{
			name: 'pending approval',
			when: 'Row action tapped but not yet recorded',
			shows: 'Sending announcement; row action disabled until the receipt settles'
		}
	];
}
