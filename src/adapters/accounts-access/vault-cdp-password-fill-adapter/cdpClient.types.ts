// @harness-uid u_ycgehoywmk
import type { ExpectedCliError } from '../../../core/development-tooling/errors';

export interface PendingCall {
	resolve: (value: unknown) => void;
	reject: (error: ExpectedCliError) => void;
}
