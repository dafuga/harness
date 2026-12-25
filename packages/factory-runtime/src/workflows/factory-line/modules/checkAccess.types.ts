// @harness-uid u_fnsxw5mqua
export type AccessSettings =
	| {
			/** `owner` must be the configured owner; `signed-in` is any actor with a non-blank id. */
			who: 'owner' | 'signed-in';
			/** Allowed session pairs; a missing side means any. */
			allow: readonly { kind?: 'browser' | 'native'; resource?: 'projects' }[];
	  }
	| {
			/** Open to everyone, with or without a session; the actor id is always empty. */
			who: 'public';
			/** Why this line is open to everyone. */
			why: string;
	  };

export interface AccessSession {
	actor: { id: string };
	kind: string;
	resource?: string;
}

export type AccessRefusal = 'not-configured' | 'no-session' | 'not-owner' | 'wrong-scope';

export type AccessDecision =
	| { allowed: true; actorId: string }
	| { allowed: false; reason: AccessRefusal };
