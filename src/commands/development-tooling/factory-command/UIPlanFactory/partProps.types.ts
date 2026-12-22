export type PropKind =
	| 'text'
	| 'content'
	| 'number'
	| 'flag'
	| 'mixed'
	| 'texts'
	| 'list'
	| 'object'
	| 'action';

/** One prop a part accepts, as the test data steps read it. */
export interface PartProp {
	name: string;
	kind: PropKind;
	required: boolean;
	choices?: string[];
	fields?: PartProp[];
}

export interface PartSource {
	part: string;
	/** Changes with the prop types and with the texts the part always shows. */
	sha256: string;
	props: PartProp[];
	fixedTexts: string[];
}
