// @harness-uid u_r42knhshry
import { ShareError } from './ShareError';

/** Fail-closed error thrown if HARNESS_SHARE_MOCK is enabled in a production or non-loopback context. */
export class ShareMockProductionError extends ShareError {
	override name = 'ShareMockProductionError';

	constructor(message: string) {
		super('MOCK_IN_PRODUCTION', message);
	}
}
