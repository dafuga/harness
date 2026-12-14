// @harness-uid u_x2ddefp2dh
/** A refused optimizer input or record, such as an unsafe factory name or a malformed ledger line. */
export class FactoryOptimizerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'FactoryOptimizerError';
	}
}
