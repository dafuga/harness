const KNOWN_PROJECT_NAMES: Record<string, string> = {
	buildflexity: 'BuildFlexity',
	elan: 'Élan',
	fluora: 'Fluora',
	harness: 'Harness',
	nudge: 'Nudge'
};

/** Format a project slug for display while preserving mixed-case and hyphenated labels. */
export function formatProjectName(raw: string | null | undefined): string {
	const trimmed = (raw ?? '').trim();
	if (!trimmed) return '';
	const known = KNOWN_PROJECT_NAMES[trimmed.toLowerCase()];
	if (known) return known;
	if (/^[a-z][a-z0-9]*$/.test(trimmed)) return trimmed[0].toUpperCase() + trimmed.slice(1);
	return trimmed;
}
