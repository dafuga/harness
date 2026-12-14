// @harness-uid u_eumdlqfrss
import type { MuseMetaErrorCode } from './MuseMeta.types';

export class MuseMetaError extends Error {
	readonly code: MuseMetaErrorCode;
	readonly retryable: boolean;

	constructor(code: MuseMetaErrorCode, message: string, retryable = false) {
		super(`${code}: ${message}`);
		this.name = 'MuseMetaError';
		this.code = code;
		this.retryable = retryable;
	}
}
