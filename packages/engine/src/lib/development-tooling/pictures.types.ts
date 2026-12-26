export type Compare = (
	reference: Buffer,
	actual: Buffer,
	threshold: number
) => { different: number; diff?: Buffer };
