import type { PrivateBrowserRuntime } from '../serveCredentialBroker.types';

/** Once the browser's work has drained, encrypt its state and lock it, whatever cleanup said. */
export async function lockBrowser({ gate, profile }: PrivateBrowserRuntime): Promise<boolean> {
	try {
		return await gate.close();
	} finally {
		await profile?.close();
	}
}
