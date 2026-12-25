import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import {
	remoteIdentity,
	remotePatterns,
	type BrowserComputerInput
} from '../../../../../../remote/src/index';
import type { BrowserRegistrationOptions } from './registerBrowserComputer.types';

/** Starts the app only to register the private browser's computer: no window, no backend. */
export const browserSwitch = 'harness-register-browser';

const fields = ['credentialHash', 'hostId', 'hostKey'];
const maxBytes = 4096;

/**
 * What `harness credential viewer-key` printed. A file with anything else in it is refused, so the
 * executor's private identity file can never be sent by mistake.
 */
async function publicHalf(path: string): Promise<BrowserComputerInput> {
	const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
	const file = openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
	try {
		const stat = fstatSync(file);
		if (!stat.isFile() || stat.size > maxBytes) throw new TypeError('Not a registration file.');
		const value = JSON.parse(readFileSync(file, 'utf8')) as BrowserComputerInput;
		const { hostId, hostKey, credentialHash } = value;
		const exact = Object.keys(value).sort().join() === fields.join();
		const shaped = remotePatterns.key.test(hostKey) && remotePatterns.hash.test(credentialHash);
		if (!exact || !shaped || (await remoteIdentity(hostKey)) !== hostId)
			throw new TypeError('Not a registration file.');
		return { hostId, hostKey, credentialHash };
	} finally {
		closeSync(file);
	}
}

/** Registers it for the account signed in on this Mac. Prints public values only; true when done. */
export async function registerBrowserComputer(
	path: string,
	{ registration, print }: BrowserRegistrationOptions
): Promise<boolean> {
	let input: BrowserComputerInput;
	try {
		input = await publicHalf(path);
	} catch {
		print('{"error":"Use the file that harness credential viewer-key printed."}');
		return false;
	}
	try {
		print(JSON.stringify(await registration.registerBrowser(input)));
		return true;
	} catch (error) {
		const signedOut = (error as { signedOut?: boolean }).signedOut === true;
		const reason = signedOut
			? 'Sign in to Harness Hub in the app first.'
			: 'The Hub did not register the browser.';
		print(JSON.stringify({ error: reason }));
		return false;
	}
}
