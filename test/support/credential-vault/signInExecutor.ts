import { writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { VaultSealAdapter } from '../../../src/adapters/accounts-access/VaultSealAdapter';
import { serveCredentialBroker } from '../../../src/workflows/accounts-access/serveCredentialBroker';
import { phoneSignature, type GooglePhone } from './googlePhone';
import type { PhoneProofRequest, SignInExecutorSetup } from './signInExecutor.types';
import { releaseHoldIn } from '../releasedHold';

/** A loopback protected-browser broker whose phone is trusted through a synthetic Google. */
export function signInExecutor(setup: SignInExecutorSetup) {
	const { state, origin, subject, deviceId, google } = setup;
	const trust = join(state, 'trust.json');
	writeFileSync(trust, JSON.stringify({ devices: setup.trusted ?? [] }));
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	releaseHoldIn(state);
	return serveCredentialBroker({
		socket: join(state, 'broker', 'broker.sock'),
		state,
		trust,
		origin,
		privateBrowserExecutor: {
			phonePort: 0,
			phoneSignIn: { subject, keys: async () => google },
			cleanup: {
				revokeInput: async () => undefined,
				disposeForm: async () => undefined,
				verifyResult: async () => true
			},
			agent: {
				socketPath: join(state, 'agent.sock'),
				agentUid,
				peerUid: () => agentUid,
				deviceId,
				reviewedRead: async () => 'ordinary result'
			},
			reviewedField: () => setup.reviewedField,
			submitField: async () => undefined
		}
	});
}

/** A device proof signed by the synthetic phone's own key. */
export function phoneProof(phone: GooglePhone, { origin, path, nonce, body }: PhoneProofRequest) {
	const unsigned = {
		deviceId: phone.deviceId,
		nonce,
		payload: Buffer.from(JSON.stringify(body)).toString('base64url')
	};
	const input = new VaultSealAdapter().deviceSigningInput(origin, path, unsigned);
	return { ...unsigned, signature: phoneSignature(phone, input) };
}

export function postPhone<T = object>(
	port: number,
	path: string,
	value: object
): Promise<[number, T]> {
	return new Promise((resolve, reject) => {
		const headers = { 'content-type': 'application/json' };
		const call = request({ port, path, method: 'POST', host: '127.0.0.1', headers }, (reply) => {
			let text = '';
			reply.setEncoding('utf8');
			reply.on('data', (chunk: string) => (text += chunk));
			reply.on('end', () => resolve([reply.statusCode!, JSON.parse(text) as T]));
		});
		call.once('error', reject);
		call.end(JSON.stringify(value));
	});
}
