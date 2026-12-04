/** One model call of a design receipt, as the checks of a run read it. */
export interface Tried {
	stage: string;
	model: string;
	outcome: string;
	/** Which try on its model this call was; a receipt without it made one try a model. */
	try?: number;
	reason?: string;
}
