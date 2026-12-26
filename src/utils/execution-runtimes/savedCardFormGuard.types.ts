export type CardFieldRole = 'card-number' | 'expiry-month' | 'expiry-year' | 'security-code';

export interface CardFormFieldDescriptor {
	role: CardFieldRole;
	name: string;
	inIframe: boolean;
	frameOrigin: string;
}

export interface CardPageSnapshot {
	pageUrl: string;
	pageToken: string;
	/** Display-only text reported by the page ("The page says"); never used to decide eligibility. */
	merchant?: string;
	/** Display-only text reported by the page ("The page says"); never used to decide eligibility. */
	amount?: string;
	fields: readonly CardFormFieldDescriptor[];
}

export interface CardFormPin {
	origin: string;
	pathname: string;
	/** Canonical origin + pathname only; never includes query or fragment. */
	address: string;
	pageToken: string;
	executor: string;
	recipeDigest: string;
}

export type CardFormRefusalReason =
	| 'insecure-origin'
	| 'cross-origin-frame'
	| 'missing-fields'
	| 'page-changed';

export type CardFormEvaluation =
	| { eligible: true; pin: CardFormPin }
	| { eligible: false; reason: CardFormRefusalReason; message: 'Type the card yourself' };

export interface CardFormGuardHooks {
	readSnapshot(): CardPageSnapshot | Promise<CardPageSnapshot>;
	clearFields?(): Promise<void>;
}
