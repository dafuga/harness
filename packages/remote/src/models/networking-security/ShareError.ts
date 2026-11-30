// @harness-uid u_axkubtn3o6
import type { ShareErrorCode } from './Share.types';

/** Typed error thrown for invalid, unauthorized, forged, or incompatible cross-user share operations. */
export class ShareError extends Error {
	override name = 'ShareError';
	readonly code: ShareErrorCode;

	constructor(code: ShareErrorCode, message: string) {
		super(message);
		this.code = code;
	}
}
