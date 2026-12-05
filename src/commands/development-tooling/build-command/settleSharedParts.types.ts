// @harness-uid u_kw7hf3onif
export type SharedPart = {
	name: string;
	description: string;
	usedBy: string[];
	decision: 'reuse' | 'adapt' | 'new';
	library: string;
};
