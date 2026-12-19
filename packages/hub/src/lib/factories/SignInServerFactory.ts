import {
	authFailure,
	authPath,
	type AuthRoute,
	type AuthRoutes
} from '../../utils/verification-evidence/authHttp';
import { authFail } from '../../utils/accounts-access/authFail';

/** Keep Google, linked-device and email verification in their existing trusted handlers. */
export function signInServerFactory(
	core: {
		status: AuthRoute;
		challenge: AuthRoute;
		google: AuthRoute;
		logout: AuthRoute;
	},
	extensions: AuthRoutes
) {
	const handlers = new Map<string, AuthRoute>([
		['GET /api/auth/status', core.status],
		['POST /api/auth/challenge', core.challenge],
		['POST /api/auth/google', core.google],
		['POST /api/auth/logout', core.logout]
	]);
	for (const [operation, handler] of Object.entries(extensions)) {
		if (handlers.has(operation)) throw new Error('Duplicate authentication route');
		handlers.set(operation, handler);
	}
	return async (request: Request): Promise<Response | null> => {
		const path = authPath(request);
		if (path === null) return null;
		try {
			const route = handlers.get(request.method + ' ' + path);
			if (route) return await route(request);
			const known = [...handlers.keys()].some((key) => key.endsWith(' ' + path));
			return authFail(known ? 'method-not-allowed' : 'not-found');
		} catch (error) {
			return authFailure(error);
		}
	};
}
