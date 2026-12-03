// @harness-uid u_kw7hf3onif
import { BoundedCommandFailure } from '../../../adapters/execution-runtimes/bounded-command-adapter/commandFailure';

/** Errno codes of a child the runtime could not start or watch: the command itself said nothing. */
const lostCodes = new Set(['EBADF', 'EAGAIN', 'EMFILE', 'ENFILE', 'ENOMEM']);

/** How often one queue command is started before the build gives the part up. */
const launchTries = 3;

/** The errno code when the runtime lost a child command; undefined when the command answered. */
export function lostChild(error: unknown): string | undefined {
	const code = error instanceof BoundedCommandFailure ? error.code : undefined;
	return code && lostCodes.has(code) ? code : undefined;
}

/**
 * Start a queue command again when its child was lost, after a short pause, at most three times.
 * A lost child may still have run: `ran` says whether a later refusal shows that it did.
 */
export async function relaunched(
	act: () => Promise<void>,
	ran: (error: unknown) => boolean,
	pauseMs = 100
): Promise<void> {
	for (let attempt = 1; ; attempt++) {
		try {
			await act();
			return;
		} catch (error) {
			if (attempt > 1 && ran(error)) return;
			if (attempt === launchTries || !lostChild(error)) throw error;
			await new Promise((resolve) => setTimeout(resolve, pauseMs * attempt));
		}
	}
}
