// @harness-uid u_ucbos7kmyv
import type {
	TrackerHostFailureCause,
	TrackerHostFailurePhase
} from '../TrackerHostProcessAdapter.types';

export class TrackerHostProcessError extends Error {
	readonly phase?: TrackerHostFailurePhase;
	readonly causeCode?: TrackerHostFailureCause;

	constructor(
		message: string,
		options?: ErrorOptions & {
			phase?: TrackerHostFailurePhase;
			causeCode?: TrackerHostFailureCause;
		}
	) {
		super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
		this.phase = options?.phase;
		this.causeCode = options?.causeCode;
	}
}
