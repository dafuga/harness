import type { Answer, HostedCall, HostedState } from './hosted-fixture';

export const handoff = 'handoff-1';
export const userCode = 'ABCD-EFGH';
const invalid: Answer = { status: 400, json: { error: 'handoff-invalid' } };

/** Wrong codes are counted as the server does: two more tries, one more, then cancelled for good. */
function wrongCode(state: HostedState): Answer {
	state.wrongCodes = (state.wrongCodes ?? 0) + 1;
	if (state.wrongCodes < 3)
		return { status: 400, json: { error: `code-wrong-${3 - state.wrongCodes}` } };
	state.native.status = 'expired';
	return { status: 400, json: { error: 'code-cancelled' } };
}

/** The approval page's routes: what is asked for, by which device, approve by a typed code, refuse. */
export function nativeAnswer(state: HostedState, call: HostedCall): Answer | null {
	if (!call.path.startsWith('/api/auth/native/')) return null;
	const known = call.body?.handoffId === handoff;
	if (call.path.endsWith('/request'))
		return known ? { json: { deviceName: state.deviceName ?? null } } : invalid;
	if (call.path.endsWith('/poll')) return known ? { json: state.native } : invalid;
	if (!state.signedIn) return { status: 401, json: { error: 'session-required' } };
	if (!known || state.native.status !== 'pending') return invalid;
	if (call.path.endsWith('/refuse')) {
		state.native.status = 'expired';
		return { json: { refused: true } };
	}
	if (call.body?.userCode !== userCode) return wrongCode(state);
	state.native.status = 'approved';
	return { json: { approved: true, resource: state.native.resource } };
}
