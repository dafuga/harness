// @harness-uid u_xwobc3h5sb
import type { LoginChallenge, NativeRequest } from './browserAuth.types';
import type { AuthStatus, SignInResult } from '../../models/accounts-access/HubAuth.types';
import type { BrowserApi } from '../browserApi';

/** Sign-in as the page sees it. The server alone decides who is signed in. */
export function browserAuth(api: BrowserApi) {
	return {
		status: () =>
			api.get<AuthStatus>('/api/hub-home', { page: 'signin', operation: 'sessionStatus' }),
		challenge: () => api.send<LoginChallenge>('POST', '/api/auth/challenge'),
		google: (credential: string, csrf: string) =>
			api.send<SignInResult>('POST', '/api/auth/google', { credential, csrf }),
		/** Asks the server to send a code to the pending address. Only a person's click calls this. */
		emailStart: () => api.send<SignInResult>('POST', '/api/auth/email/start'),
		/** The typed code travels in the body; the pending proof is the browser's own cookie. */
		emailVerify: (code: string) =>
			api.send<SignInResult>('POST', '/api/auth/email/verify', { code }),
		logout: () => api.send<{ ok: boolean }>('POST', '/api/auth/logout'),
		nativeRequest: (handoffId: string) =>
			api.send<NativeRequest>('POST', '/api/auth/native/poll', { handoffId }),
		/** The asking device's own name, for a signed-in browser only. */
		nativeDeviceName: (handoffId: string) =>
			api.send<{ deviceName: string | null }>('POST', '/api/auth/native/request', { handoffId }),
		/** Cancels the request; it can never approve one. */
		nativeRefuse: (handoffId: string) =>
			api.send<{ refused: boolean }>('POST', '/api/auth/native/refuse', { handoffId }),
		/** The typed code travels in the body; the signed-in browser session is the approver. */
		nativeApprove: (handoffId: string, userCode: string) =>
			api.send<{ approved: boolean; resource: string }>('POST', '/api/auth/native/approve', {
				handoffId,
				userCode
			})
	};
}

export type { LoginChallenge, NativeRequest, BrowserAuth } from './browserAuth.types';
