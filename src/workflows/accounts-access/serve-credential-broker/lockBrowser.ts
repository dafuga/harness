import type { PrivateBrowserRuntime } from '../serveCredentialBroker.types';

/** Once the browser's work has drained, encrypt its state and lock it, whatever cleanup said. */
export async function lockBrowser(runtime: PrivateBrowserRuntime): Promise<boolean> {
	const { gate, profile, stream } = runtime;
	try {
		// The gate stops everyone first, so ending the viewers cannot be what fails the lock.
		const closed = await gate.close();
		await stream?.close();
		return closed;
	} finally {
		await profile?.close();
		stream?.disconnect();
	}
}
