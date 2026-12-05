// @harness-uid u_kw7hf3onif
/** What the gate reads of a plan: its page, its run folder and the design it was made from. */
export interface GatedPlan {
	name: string;
	folder: string;
	designRevision: string;
}
