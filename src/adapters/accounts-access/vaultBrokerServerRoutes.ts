import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { z } from 'zod';
import { privateBrowserPhonePaths } from '../../services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserPhoneRoutes } from '../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import {
	VaultWireValidator,
	vaultChallenge,
	vaultLeaseCall,
	vaultLeaseIssue,
	vaultProof,
	vaultSessionRequest,
	vaultTicket
} from '../../validators/accounts-access/VaultWireValidator';
import type {
	VaultBrokerRoute as Route,
	VaultBrokerServerConfig
} from './VaultBrokerServerAdapter.types';

const maxBody = 400 * 1024;
const wire = new VaultWireValidator();
const queueChallengePath = '/v1/device/challenge';
const phoneQueuePath = '/v1/device/requests';
const queueChallenge = z.strictObject({
	path: z.literal(phoneQueuePath),
	expiresAt: z.number().int()
});

function route<T>(schema: z.ZodType<T>, run: (body: T, uid: number | null) => unknown): Route {
	return { schema, run };
}

export function buildBrokerRoutes(config: VaultBrokerServerConfig) {
	const { broker, keeper, devices, privateBrowser } = config;
	const browserRoutes = privateBrowser ? privateRoutes(privateBrowser) : {};
	const phoneRoutes = { ...nativeQueueRoutes(devices, config.phoneSignIn), ...browserRoutes };
	const routes: Record<string, Route> = {
		'/v1/session/requests': route(vaultSessionRequest, (body, uid) => broker.create(body, uid)),
		'/v1/session/status': route(vaultTicket, (body, uid) => ({
			status: broker.status(body, uid)
		})),
		'/v1/session/claim': route(vaultTicket, (body, uid) => broker.claim(body, uid)),
		'/v1/session/generate-password': route(vaultTicket, async (body, uid) => ({
			status: await broker.generatePassword(body, uid)
		})),
		'/v1/session/cancel': route(vaultTicket, (body, uid) => ({
			status: broker.cancel(body, uid)
		})),
		'/v1/session/lease': route(vaultLeaseIssue, ({ teardown, ...ticket }, uid) =>
			keeper.issue(ticket, uid, teardown)
		),
		'/v1/session/attach': route(vaultLeaseCall, (body, uid) =>
			keeper.attach(body.lease, body.session, uid)
		),
		'/v1/session/finish': route(vaultLeaseCall, (body, uid) =>
			keeper.finish(body.lease, body.session, uid)
		),
		'/v1/device/decision': route(vaultProof, (body) => ({ status: broker.decide(body) })),
		'/v1/device/history': route(vaultProof, (body) => ({ history: broker.history(body) })),
		[queueChallengePath]: route(vaultChallenge, (body) => devices.issue(body.deviceId)),
		[phoneQueuePath]: route(vaultProof, (body) => broker.queue(body)),
		...browserRoutes
	};
	return { routes, phoneRoutes };
}

function nativeQueueRoutes(
	devices: VaultBrokerServerConfig['devices'],
	signIn: VaultBrokerServerConfig['phoneSignIn']
): Record<string, Route> {
	return {
		...(signIn && { '/v1/device/bind': route(z.unknown(), (body) => signIn.bind(body)) }),
		[queueChallengePath]: route(vaultProof, (proof) => {
			const { path, expiresAt } = wire.json(
				queueChallenge,
				Buffer.from(proof.payload, 'base64url'),
				'device challenge'
			);
			return devices.issueSigned(proof, {
				requestPath: queueChallengePath,
				responsePath: path,
				expiresAt
			});
		}),
		[phoneQueuePath]: route(vaultProof, (proof) => {
			devices.authenticate(phoneQueuePath, proof, 'required');
			// This phone connection offers private-browser requests on a separate route.
			return { serverTime: Date.now(), requests: [] };
		})
	};
}

function privateRoutes(delivery: PrivateBrowserPhoneRoutes): Record<string, Route> {
	return {
		[privateBrowserPhonePaths.challenge]: route(vaultProof, (proof) => delivery.challenge(proof)),
		[privateBrowserPhonePaths.offer]: route(vaultProof, (proof) => delivery.signedOffer(proof)),
		[privateBrowserPhonePaths.submit]: route(vaultProof, async (proof) => ({
			status: await delivery.submit(proof)
		})),
		[privateBrowserPhonePaths.viewerGrant]: route(vaultProof, async (proof) => ({
			status: (await delivery.grantViewer(proof)) ? 'approved' : 'unavailable'
		}))
	};
}

export async function readBrokerBody(request: IncomingMessage): Promise<Buffer> {
	const chunks: Buffer[] = [];
	let length = 0;
	for await (const chunk of request as AsyncIterable<Buffer>) {
		length += chunk.length;
		if (length > maxBody) throw new VaultBrokerError(413, 'Request is too large.');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks, length);
}

export function sendBrokerJson(response: ServerResponse, status: number, value: unknown): void {
	const text = JSON.stringify(value);
	const headers = {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	};
	response.writeHead(status, { ...headers, 'Content-Length': Buffer.byteLength(text) });
	response.end(text);
}

export async function closeBrokerListener(server: Server | null): Promise<void> {
	if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
}
