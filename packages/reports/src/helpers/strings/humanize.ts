// @harness-uid u_5hlw2jcv7w
/** An identifier of any casing as the words it is made of. */
/** @pure */
export function humanize(name: string): string {
	return name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/[_\-.]+/g, ' ')
		.trim()
		.toLowerCase();
}

/** @pure Human-readable status label: underscores/hyphens to spaces, first letter capitalized. */
export function statusLabel(value: string | null | undefined): string {
	if (!value) return '';
	const words = humanize(value);
	return words ? words[0].toUpperCase() + words.slice(1) : '';
}
