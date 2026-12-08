// @harness-uid u_gd2k2m4p3x
export class GeminiDecisionsError extends Error {
	readonly code: string;

	constructor(message: string, code = 'DECISIONS_ERROR') {
		super(message);
		this.name = 'GeminiDecisionsError';
		this.code = code;
	}
}
