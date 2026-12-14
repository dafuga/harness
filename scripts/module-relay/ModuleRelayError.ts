// @harness-uid u_q76vlapkhq
/** An assignment or checkpoint could not safely advance through the NUC relay. */
export class ModuleRelayError extends Error {
	override readonly name = 'ModuleRelayError';
}
