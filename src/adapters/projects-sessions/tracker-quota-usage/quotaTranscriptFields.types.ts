// @harness-uid u_ppypctuk2e
export type QuotaJsonValue =
	| string
	| number
	| boolean
	| null
	| undefined
	| readonly QuotaJsonValue[]
	| QuotaJsonRow;

export interface QuotaJsonRow {
	[key: string]: QuotaJsonValue;
}
