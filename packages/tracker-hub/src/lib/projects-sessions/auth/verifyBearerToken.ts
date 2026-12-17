const encoder = new TextEncoder();

/** Compare a bearer token with the expected one in constant time. */
export async function verifyBearerToken(
	header: string | undefined,
	expected: string
): Promise<boolean> {
	if (!header?.startsWith('Bearer ')) return false;
	const provided = header.slice('Bearer '.length).trim();
	const [actualDigest, expectedDigest] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(provided)),
		crypto.subtle.digest('SHA-256', encoder.encode(expected))
	]);
	const a = new Uint8Array(actualDigest);
	const b = new Uint8Array(expectedDigest);
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}
