// @harness-uid u_teby7hzxbw
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { XFeedErrorCode } from './xFeed.types';

/** Structured failure from X feed reading or policy guards so broken replies never look empty. */
export class XFeedError extends ExpectedCliError {
	constructor(
		readonly code: XFeedErrorCode,
		message: string
	) {
		super(message);
		this.name = 'XFeedError';
	}
}
