// adapter.vaultrequestsfactory-open-native (adapter): Handle onReview by launching only the available native Vault; never post an approval or denial decision from web.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeOpenNative(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onReview === undefined) {
		throw codedError('missing input onReview', 'INVALID_INPUT');
	}
	if (input.vaultAvailable !== true) {
		throw codedError('native iPhone Vault launcher is unavailable', 'NATIVE_VAULT_UNAVAILABLE');
	}
	if (typeof input.onReview === 'function') {
		await (input.onReview as () => unknown)();
	}

	return { launched: true };
}
