export type SecretKind = 'password' | 'card' | 'code' | 'key';

export interface SecretRequirement {
	id?: string;
	kind: SecretKind;
	label: string;
	site?: string;
	accountHint?: string;
	reason?: string;
	destination?: string;
}

export interface SecretSavedSummary {
	id?: string;
	kind: SecretKind;
	label: string;
	site?: string;
}
