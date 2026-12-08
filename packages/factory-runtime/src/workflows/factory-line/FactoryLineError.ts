// @harness-uid u_nxktfopwf2
import type { FactoryLineErrorOptions } from './FactoryLineError.types';

/** A step or run failure; `retryable` says whether another attempt may help, `cancelled` marks a stopped run. */
export class FactoryLineError extends Error {
	readonly retryable: boolean;
	readonly cancelled: boolean;

	constructor(message: string, options: FactoryLineErrorOptions = {}) {
		super(message);
		this.name = 'FactoryLineError';
		this.retryable = options.retryable ?? false;
		this.cancelled = options.cancelled ?? false;
	}
}

export function errorMessage(error: unknown): string {
	if (error instanceof Error) return error.message;
	return typeof error === 'string' ? error : 'step failed';
}
