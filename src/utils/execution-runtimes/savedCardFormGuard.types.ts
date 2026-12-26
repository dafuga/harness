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
	merchant?: string;
	amount?: string;
	fields: readonly CardFormFieldDescriptor[];
}

export interface CardFormPin {
	origin: string;
	pathname: string;
	pageToken: string;
	fieldKeys: readonly string[];
	recipeDigest: string;
}

export type CardFormRefusalReason =
	| 'insecure-origin'
	| 'missing-details'
	| 'cross-origin-frame'
	| 'missing-fields'
	| 'page-changed';

export type CardFormEvaluation =
	| { eligible: true; pin: CardFormPin }
	| { eligible: false; reason: CardFormRefusalReason; message: 'Type the card yourself' };

export interface CardCloudMetadata {
	id: string;
	label: string;
	last4: string;
	usedFirst: boolean;
}
