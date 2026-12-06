// @harness-uid u_4rnjtzp6cn
import { redactSecrets } from '../agents-providers/redactSecrets';

const limit = 300;

/** @pure One bounded, redacted line naming an error and what caused it, safe for a log. */
export function trackerFailureCause(error: unknown): string {
	const parts = [describe(error)];
	const cause = error instanceof Error ? error.cause : undefined;
	if (cause !== undefined) parts.push(`caused by ${describe(cause)}`);
	return redactSecrets(parts.join('; '))
		.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ')
		.trim()
		.slice(0, limit);
}

function describe(error: unknown): string {
	if (error instanceof Error || error instanceof DOMException)
		return `${error.name}: ${error.message}`;
	return typeof error === 'string' ? error : 'unknown error';
}
