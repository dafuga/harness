// adapter.vaultrequestsfactory-present-guidance (adapter): Provide approvalGuidance explaining decisions stay on iPhone and reviewLabel when launch is supported.

function codedError(message: string, code: 'INVALID_INPUT' | 'UNAUTHORIZED' | 'NATIVE_VAULT_UNAVAILABLE'): Error {
	return Object.assign(new Error(message), { code });
}

export async function executePresentGuidance(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (typeof input.vaultAvailable !== 'boolean') {
		throw codedError('vaultAvailable must be a boolean', 'INVALID_INPUT');
	}

	return {
		approvalGuidance: 'Vault decisions are made on iPhone.',
		reviewLabel: input.vaultAvailable ? 'Review on iPhone' : ''
	};
}
