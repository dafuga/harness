// @harness-uid u_kw7hf3onif
export interface ExtractedDataField {
	tag: string;
	selector: string;
	field: string;
	component?: string;
	list?: { itemFields: string[] };
	operations?: { label: string; selectors: string[] }[];
	label: string;
}
