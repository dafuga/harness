// @harness-uid u_qtf7etjgtw
/**
 * Generates packages/remote/test/support/share-vectors.json using node:crypto and @hpke/core
 * independently of WebCrypto helpers so TypeScript and Apple Swift verify identical vectors.
 * Run once: `bun scripts/share-vectors.ts`.
 */
export async function generateShareVectors(): Promise<void> {
	throw new Error('Not implemented');
}
