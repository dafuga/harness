// @harness-uid u_eltmiglca4
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import { z } from 'zod';
import {
	privateBrowserPhonePaths,
	type PrivateBrowserPhoneService
} from '../../services/execution-runtimes/PrivateBrowserPhoneService';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import {
	vaultPurchaseRoutes,
	vaultPurchaseProof
} from '../../validators/accounts-access/VaultPaymentValidator';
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

/**
 * The broker's local endpoint: JSON over a Unix socket in an owner-only directory. Session
 * routes carry the kernel-verified peer user into every call; device routes carry phone proofs.
 */
export class VaultBrokerServerAdapter {
	private readonly routes: Record<string, Route>;
	private readonly phoneRoutes: Record<string, Route>;
	private server: Server | null = null;
	private phone: Server | null = null;

	constructor(private readonly config: VaultBrokerServerConfig) {
		const { broker, keeper, devices, privateBrowser, payments } = config;
		const browserRoutes = privateBrowser ? privateRoutes(privateBrowser) : {};
		this.phoneRoutes = { ...nativeQueueRoutes(devices, config.phoneSignIn), ...browserRoutes };
		this.routes = {
			'/v1/session/requests': route(vaultSessionRequest, (body, uid) => broker.create(body, uid)),
			'/v1/session/status': route(vaultTicket, (body, uid) => ({
				status: broker.status(body, uid)
			})),
			'/v1/session/claim': route(vaultTicket, (body, uid) => broker.claim(body, uid)),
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
			[queueChallengePath]: route(vaultChallenge, (body) => devices.issue(body.deviceId)),
			[phoneQueuePath]: route(vaultProof, (body) => broker.queue(body)),
			...browserRoutes
		};
		if (payments) {
			this.routes[vaultPurchaseRoutes.queue] = route(vaultPurchaseProof, (body) =>
				payments.queue(body)
			);
			this.routes[vaultPurchaseRoutes.decision] = route(vaultPurchaseProof, (body) => ({
				status: payments.decide(body)
			}));
		}
	}

	async listen(): Promise<string> {
		const { socketPath } = this.config;
		mkdirSync(dirname(socketPath), { recursive: true, mode: 0o700 });
		chmodSync(dirname(socketPath), 0o700);
		rmSync(socketPath, { force: true });
		const server = this.createListener(this.routes);
		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(socketPath, () => resolve());
		});
		chmodSync(socketPath, 0o600);
		this.server = server;
		return socketPath;
	}

	/** Incoming phone requests still use the broker's signed device protocol. */
	async listenPhone(port: number): Promise<number> {
		if (
			this.phone ||
			!this.config.privateBrowser ||
			!Number.isInteger(port) ||
			port < 0 ||
			port > 65_535
		) {
			throw new ExpectedCliError('Invalid private browser phone listener configuration.');
		}
		const phone = this.createListener(this.phoneRoutes);
		await new Promise<void>((resolve, reject) => {
			phone.once('error', reject);
			phone.listen(port, '127.0.0.1', resolve);
		});
		this.phone = phone;
		const address = phone.address();
		if (!address || typeof address === 'string')
			throw new ExpectedCliError('Phone listener unavailable.');
		return address.port;
	}

	async close(): Promise<void> {
		const servers = [this.phone, this.server];
		this.phone = null;
		this.server = null;
		await Promise.all(servers.map(closeListener));
		rmSync(this.config.socketPath, { force: true });
	}

	private createListener(routes: Record<string, Route>): Server {
		return createServer({ requestTimeout: 7_000, headersTimeout: 5_000 }, (request, response) => {
			void this.handle(request, response, routes);
		});
	}

	private async handle(
		request: IncomingMessage,
		response: ServerResponse,
		routes: Record<string, Route>
	): Promise<void> {
		try {
			const path = request.url ?? '';
			if (request.method !== 'POST' || !Object.hasOwn(routes, path)) {
				throw new VaultBrokerError(404, 'Unknown route.');
			}
			const route = routes[path];
			if (request.headers['content-type'] !== 'application/json') {
				throw new VaultBrokerError(415, 'Expected an application/json request.');
			}
			const uid = this.config.peerUid?.(request.socket) ?? null;
			const body = wire.json(route.schema, await readBody(request), 'request');
			send(response, 200, await route.run(body as never, uid));
		} catch (error) {
			const known = error instanceof VaultBrokerError;
			send(response, known ? error.status : 500, {
				error: known ? error.message : 'Broker error.'
			});
		}
	}
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
	const chunks: Buffer[] = [];
	let length = 0;
	for await (const chunk of request as AsyncIterable<Buffer>) {
		length += chunk.length;
		if (length > maxBody) throw new VaultBrokerError(413, 'Request is too large.');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks, length);
}

function send(response: ServerResponse, status: number, value: unknown): void {
	const text = JSON.stringify(value);
	const headers = {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	};
	response.writeHead(status, { ...headers, 'Content-Length': Buffer.byteLength(text) });
	response.end(text);
}

async function closeListener(server: Server | null): Promise<void> {
	if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
}

function route<T>(schema: z.ZodType<T>, run: (body: T, uid: number | null) => unknown): Route {
	return { schema, run };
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
			return { serverTime: Date.now(), requests: [] };
		})
	};
}

function privateRoutes(delivery: PrivateBrowserPhoneService): Record<string, Route> {
	return {
		[privateBrowserPhonePaths.challenge]: route(vaultProof, (proof) => delivery.challenge(proof)),
		[privateBrowserPhonePaths.offer]: route(vaultProof, (proof) => delivery.signedOffer(proof)),
		[privateBrowserPhonePaths.submit]: route(vaultProof, async (proof) => ({
			status: (await delivery.submit(proof)) ? 'completed' : 'unavailable'
		})),
		[privateBrowserPhonePaths.viewerGrant]: route(vaultProof, (proof) => ({
			status: delivery.grantViewer(proof) ? 'approved' : 'unavailable'
		}))
	};
}

export type { VaultBrokerServerConfig } from './VaultBrokerServerAdapter.types';
