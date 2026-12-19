// @harness-uid u_z3vfxlrgpp
import type { HubAuthControllerOptions } from './HubAuthController.types';
import type { Actor } from 'collaboration';
import type { AuthStatus, SignInResult } from '../../../../models/accounts-access/HubAuth.types';
import { BROWSER_TTL } from '../../../../repositories/projects-sessions/SessionRepository';
import { PENDING_TTL } from '../../../../services/verification-evidence/email-proof-service/EmailProofService';
import { CHALLENGE_TTL } from '../../../../services/accounts-access/LoginChallengeService';
import {
	CHALLENGE_COOKIE,
	EMAIL_PROOF_COOKIE,
	SESSION_COOKIE,
	authCookies,
	clearCookie,
	issueCookie
} from '../../../../utils/accounts-access/authCookies';
import { authFail } from '../../../../utils/accounts-access/authFail';
import {
	authHttp,
	hasAuthorization,
	readJson
} from '../../../../utils/verification-evidence/authHttp';
import { signInServerFactory } from '../../../factories/SignInServerFactory';
import { AuthRequestValidator } from '../../../../validators/accounts-access/AuthRequestValidator';

/** HTTP entry for sign-in, account devices and GitHub connection. */
export class HubAuthController {
	private readonly input = new AuthRequestValidator();
	readonly handle: ReturnType<typeof signInServerFactory>;

	constructor(private readonly options: HubAuthControllerOptions) {
		this.handle = signInServerFactory(
			{
				status: (request) => this.status(request),
				challenge: (request) => this.challenge(request),
				google: (request) => this.google(request),
				logout: (request) => this.logout(request)
			},
			options.routes
		);
	}

	private async status(request: Request): Promise<Response> {
		const session = await this.options.sessions.resolve(request);
		const pending = session ? null : authCookies(request, EMAIL_PROOF_COOKIE);
		const emailProof = await this.options.emailProofs.status(pending);
		const status: AuthStatus = {
			actor: session?.actor ?? null,
			configured: true,
			clientId: this.options.clientId,
			...(emailProof ? { emailProof } : {})
		};
		return authHttp(status);
	}

	private async challenge(request: Request): Promise<Response> {
		if (this.options.sessions.crossOrigin(request)) return authFail('origin-denied');
		const { cookie, challenge } = await this.options.challenges.issue();
		const options = { maxAge: CHALLENGE_TTL / 1000, sameSite: 'Strict' as const };
		return authHttp(challenge, { cookies: [issueCookie(CHALLENGE_COOKIE, cookie, options)] });
	}

	/** Origin, then body shape, then the one-time challenge, then Google's signature. */
	private async google(request: Request): Promise<Response> {
		const { sessions, challenges, google, emailProofs } = this.options;
		if (sessions.crossOrigin(request)) return authFail('origin-denied');
		const body = this.input.google(await readJson(request));
		const nonce = await challenges.consume(authCookies(request, CHALLENGE_COOKIE), body.csrf);
		const identity = await google.verify(body.credential, nonce);
		const direct = identity.authoritative || (await emailProofs.proven(identity.actor));
		return direct ? this.signedIn(identity.actor) : this.pending(identity.actor);
	}

	private async signedIn(actor: Actor): Promise<Response> {
		const grant = { kind: 'browser' as const, actor, resource: 'projects', parentHash: null };
		const { credential } = await this.options.repository.issue(grant);
		const session = { maxAge: BROWSER_TTL / 1000, sameSite: 'Lax' as const };
		const cookies = [
			issueCookie(SESSION_COOKIE, credential, session),
			clearCookie(CHALLENGE_COOKIE, 'Strict'),
			clearCookie(EMAIL_PROOF_COOKIE, 'Strict')
		];
		const result: SignInResult = { actor };
		return authHttp(result, { cookies });
	}

	/** The address still has to be proven: a pending-proof cookie and no session of any kind. */
	private async pending(actor: Actor): Promise<Response> {
		const { cookie, status } = await this.options.emailProofs.open(actor);
		const kept = { maxAge: PENDING_TTL / 1000, sameSite: 'Strict' as const };
		const cookies = [
			issueCookie(EMAIL_PROOF_COOKIE, cookie, kept),
			clearCookie(CHALLENGE_COOKIE, 'Strict'),
			clearCookie(SESSION_COOKIE, 'Lax')
		];
		const result: SignInResult = { actor: null, emailProof: status };
		return authHttp(result, { cookies });
	}

	/** Revokes the presented session with what it approved, and ends a pending email proof. */
	private async logout(request: Request): Promise<Response> {
		const { sessions, repository, emailProofs } = this.options;
		const native = hasAuthorization(request);
		if (!native && sessions.crossOrigin(request)) return authFail('origin-denied');
		const session = await sessions.resolve(request);
		if (session) await repository.revoke(session);
		if (native) return authHttp({ ok: true });
		await emailProofs.cancel(authCookies(request, EMAIL_PROOF_COOKIE));
		const cookies = [clearCookie(EMAIL_PROOF_COOKIE, 'Strict'), clearCookie(SESSION_COOKIE, 'Lax')];
		return authHttp({ ok: true }, { cookies });
	}
}

export type { HubAuthControllerOptions } from './HubAuthController.types';
