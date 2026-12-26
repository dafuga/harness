import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import type { Duplex } from 'node:stream';
import { VaultSealAdapter } from '../../src/adapters/accounts-access/VaultSealAdapter';
import { privateBrowserPhonePaths as paths } from '../../src/services/execution-runtimes/PrivateBrowserPhoneService';

const origin = 'https://broker.test';
const deviceId = 'synthetic-phone';
const vault = new VaultSealAdapter();

/** Test-only phone. Neither private material nor the unsealed profile key leaves this process. */
export function syntheticPhone() {
	const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
	const point = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-65);
	const key = randomBytes(32).toString('base64url');
	function proof(path: string, data: object, nonce = randomBytes(32).toString('base64url')) {
		const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
		const fields = { deviceId, nonce, payload };
		const input = vault.deviceSigningInput(origin, path, fields);
		const options = { key: pair.privateKey, dsaEncoding: 'ieee-p1363' as const };
		return { ...fields, signature: sign('sha256', input, options).toString('base64url') };
	}
	return {
		device: { id: deviceId, role: 'approver' as const, signingKey: point.toString('base64url') },
		origin,
		proof,
		pins: {
			PROFILE_BROWSER: 'full',
			PROFILE_VERSION: '158.0.8127.88',
			PROFILE_DEVICE: deviceId,
			PROFILE_BROKER: origin,
			PROFILE_APPROVER: point.toString('base64url')
		},
		async decision(connect: () => Duplex, mode = 'approve') {
			const challenge = (path: string) =>
				post(
					connect,
					paths.challenge,
					proof(paths.challenge, { path, expiresAt: Date.now() + 20_000 })
				);
			const first = await challenge(paths.offer);
			const { offer } = await post(connect, paths.offer, proof(paths.offer, {}, first.nonce));
			const { runnerPublicKey, ...scope } = offer;
			if (
				scope.action !== 'unlock-profile' ||
				vault.keyFingerprint(runnerPublicKey) !== scope.runnerFingerprint
			)
				throw new Error('Invalid unlock scope');
			const next = await challenge(paths.submit);
			const value = mode === 'wrong-key' ? randomBytes(32).toString('base64url') : key;
			const sealed = vault.seal(runnerPublicKey, scope.requestId, Buffer.from(value));
			if (mode === 'scope') scope.tabId = 'different';
			const data =
				mode === 'deny' ? { requestId: scope.requestId, decision: 'deny' } : { ...scope, sealed };
			const signed = proof(paths.submit, data, next.nonce);
			if (mode === 'forged') signed.signature = randomBytes(64).toString('base64url');
			return (channel = connect) => post(channel, paths.submit, signed);
		}
	};
}

async function post(connect: () => Duplex, path: string, proof: object) {
	const stream = connect();
	const body = JSON.stringify(proof);
	const headers = `Content-Type: application/json\r\nContent-Length: ${body.length}`;
	stream.write(`POST ${path} HTTP/1.0\r\n${headers}\r\n\r\n${body}`);
	let response = '';
	try {
		for await (const chunk of stream) response += chunk.toString();
	} finally {
		stream.destroy();
	}
	if (!/^HTTP\/1\.[01] 200 /u.test(response)) throw new Error('Unlock refused');
	return JSON.parse(response.split('\r\n\r\n')[1]);
}
