import type { ViewerCodeCredentials, ViewerCodeParts } from './viewerCode.types';
import { fromBase64Url, randomBytes, remoteBytes, toBase64Url } from './remoteBytes';
import { remotePatterns } from './remoteIdentity';

const label = 'harness-remote/v1/viewer-code';

async function digest(...fields: string[]): Promise<Uint8Array> {
	const text = remoteBytes([label, ...fields].join('\n'));
	return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(text)));
}

/** Hides a device's number, and holds the device to it before it learns the computer's. */
export async function viewerCommitment(deviceNumber: string): Promise<string> {
	return toBase64Url(await digest('commitment', deviceNumber));
}

/**
 * The six digits a device shows and its computer works out for itself. Both keys and one random
 * number of each side go in, so a key that was swapped on the way gives two different codes.
 */
export async function viewerCode(parts: ViewerCodeParts): Promise<string> {
	const { hostKey, deviceKey, hostNumber, deviceNumber } = parts;
	const bytes = await digest('code', hostKey, deviceKey, hostNumber, deviceNumber);
	const value = bytes.subarray(0, 6).reduce((sum, byte) => sum * 256 + byte, 0);
	return String(value % 1_000_000).padStart(6, '0');
}

/** A new secret number of one side. */
export function viewerNumber(): string {
	return toBase64Url(randomBytes(32));
}

/**
 * The device's side. It uses the key it really talks to, and shows the code to the person only
 * after both numbers are fixed. A code is good for one try.
 */
export async function shownViewerCode(
	credentials: ViewerCodeCredentials,
	request: (method: 'browserPair', input: Record<string, unknown>) => Promise<unknown>
): Promise<string> {
	const deviceNumber = viewerNumber();
	const answer = await request('browserPair', { commitment: await viewerCommitment(deviceNumber) });
	const hostNumber = String((answer as { number?: unknown } | null)?.number);
	if (!remotePatterns.challenge.test(hostNumber) || fromBase64Url(hostNumber).length !== 32)
		throw new TypeError('The computer sent no usable number.');
	await request('browserPair', { number: deviceNumber });
	const { hostKey, keys } = credentials;
	return viewerCode({ hostKey, deviceKey: keys.publicKey, hostNumber, deviceNumber });
}
