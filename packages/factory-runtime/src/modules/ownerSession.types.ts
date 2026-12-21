// @harness-uid u_4x5mea66el
/** The verified session fields the owner checks read. */
export interface OwnerSession {
	actor: { id: string };
	kind: string;
	resource?: string;
}

/** `allowed`, or why the caller is refused. Each factory maps refusals to its own reply. */
export type OwnerDecision = 'allowed' | 'no-session' | 'not-owner' | 'wrong-scope';
