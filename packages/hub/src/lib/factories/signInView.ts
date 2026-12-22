import type { AuthStatus } from '../../models/accounts-access/HubAuth.types';

/** Project only the next available screen. Never return a credential to the view. */
export function signInState(status: AuthStatus | null | undefined, hasEmailProof: boolean) {
	if (!status) return { screen: 'checking' } as const;
	if (status.actor) return { screen: 'signed-in' } as const;
	if (!status.configured) return { screen: 'unavailable' } as const;
	if (hasEmailProof) return { screen: 'email-proof' } as const;
	if (!status.clientId) return { screen: 'unavailable' } as const;
	return { screen: 'google', clientId: status.clientId } as const;
}

/** The host validates the challenge, session, scope, approval and expiry again. */
export function deviceApproval(
	request: 'reading' | 'pending' | 'approved' | 'refused' | 'expired' | 'cancelled' | 'unavailable',
	code: string,
	blocked: boolean
) {
	if (blocked || request !== 'pending') return null;
	const groups = /^([A-HJ-NP-Z2-9]{4})[- ]?([A-HJ-NP-Z2-9]{4})$/.exec(code.trim().toUpperCase());
	return groups ? groups[1] + '-' + groups[2] : null;
}
