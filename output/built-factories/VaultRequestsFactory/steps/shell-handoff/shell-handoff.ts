// adapter.vaultrequestsfactory-shell-handoff (adapter): Provide assembly-only shell copy (chiefLabel, phoneLabel) and onChief handoff while VaultChief remains an inert spacer.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeShellHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onChief === undefined) {
		throw codedError('missing input onChief', 'INVALID_INPUT');
	}

	return {
		chiefLabel: 'Chief of Staff',
		phoneLabel: 'iPhone Vault'
	};
}
