// adapter.vaultrequestsfactory-return-home (adapter): Handle onBack by closing Vault and restoring the previous Home context.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeReturnHome(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onBack === undefined) {
		throw codedError('missing input onBack', 'INVALID_INPUT');
	}
	if (typeof input.onBack === 'function') {
		await (input.onBack as () => unknown)();
	}

	const restoredContext =
		typeof input.previousContext === 'string' && input.previousContext.trim()
			? input.previousContext.trim()
			: 'home';

	return {
		closed: true,
		restoredContext
	};
}
