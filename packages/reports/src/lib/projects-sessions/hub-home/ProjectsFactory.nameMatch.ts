/** @pure Whether a row belongs to the named project, ignoring case and outer space. */
export function matchesProject(candidate: string | null | undefined, target: string): boolean {
	return Boolean(target) && norm(candidate) === norm(target);
}

function norm(value: string | null | undefined): string {
	return (value ?? '').trim().toLowerCase();
}
