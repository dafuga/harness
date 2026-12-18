import type { readClaim, readLanding } from './areaLandingInput';
export type Claim = ReturnType<typeof readClaim>;
export type Landing = ReturnType<typeof readLanding> & { generation: number };
export type Decision = { allowed: boolean; reason: string; fields?: Record<string, unknown> };
export type Owner = {
	id: string;
	repo: string;
	node: string;
	token: string;
	attempt: number;
	areas: string;
};
export type Slot = {
	ticket: string;
	id: string;
	pr: number;
	repo: string;
	node: string;
	phase: string;
};
export type Receipt = {
	base: string;
	head: string;
	tree: string;
	mode: string;
	host: string;
	checkCount: number;
	requestId: string | null;
	recordedAt: number;
};
