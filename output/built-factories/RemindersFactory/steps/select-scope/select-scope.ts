// adapter.remindersfactory-select-scope (adapter): Handle shell onScope selection (work/personal/all) without duplicating page switches.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

type Scope = 'work' | 'personal' | 'all';

function normalizeScope(scope: unknown): Scope {
	if (typeof scope !== 'string') return 'all';
	const normalized = scope.trim().toLowerCase();
	if (normalized === 'work' || normalized === 'personal' || normalized === 'all') {
		return normalized;
	}
	return 'all';
}

export async function executeSelectScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onScope === undefined && typeof input.scope !== 'string') {
		throw codedError('onScope or string scope is required', 'INVALID_INPUT');
	}
	const selectedScope = normalizeScope(input.scope);
	if (typeof input.onScope === 'function') {
		(input.onScope as (scope: Scope) => unknown)(selectedScope);
	}
	return { selectedScope };
}
