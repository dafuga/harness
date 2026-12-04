// @harness-uid u_tfvarpjbcu
import { errors } from 'playwright';
import type { FailureStage } from './shadowTypes';
import type { UntrustedValue } from './untrustedValue.types';

/** Typed deadline failure: the step did not finish in time. Never inferred from message text. */
export class DeadlineError extends Error {
	readonly deadline = true;
	constructor(
		readonly stage: FailureStage,
		label: string,
		ms: number
	) {
		super(`${label} did not finish within ${ms} ms.`);
		this.name = 'DeadlineError';
	}
}

export function withDeadline<T>(
	work: Promise<T>,
	ms: number,
	stage: FailureStage,
	label: string
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	work.catch(() => undefined);
	const expiry = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new DeadlineError(stage, label, ms)), ms);
	});
	return Promise.race([work, expiry]).finally(() => clearTimeout(timer));
}

/** Timeout only for a typed deadline or a Playwright TimeoutError, whatever the message says. */
export function isTimeoutError(err: UntrustedValue): boolean {
	return err instanceof DeadlineError || err instanceof errors.TimeoutError;
}

export function sleep(ms: number): Promise<void> {
	return new Promise((done) => setTimeout(done, ms));
}
