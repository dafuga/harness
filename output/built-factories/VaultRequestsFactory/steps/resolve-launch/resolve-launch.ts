// adapter.vaultrequestsfactory-resolve-launch (adapter): Return vaultAvailable true only when an authorized native iPhone Vault handler exists.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeResolveLaunch(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (typeof input.nativeHandlerAvailable !== 'boolean') {
		throw codedError('nativeHandlerAvailable must be a boolean', 'INVALID_INPUT');
	}

	const vaultAvailable = Boolean(input.authorized === true && input.nativeHandlerAvailable === true);
	return { vaultAvailable };
}
