import type { SpeechErrorCode } from './SpeechServerFactory.types';

export class SpeechProviderError extends Error {
	readonly code: SpeechErrorCode;
	readonly status: number;
	readonly mock: boolean;

	constructor(code: SpeechErrorCode, status: number, mock = false) {
		super(code);
		this.name = 'SpeechProviderError';
		this.code = code;
		this.status = status;
		this.mock = mock;
	}
}
