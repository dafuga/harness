// @harness-uid u_eltmiglca4
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import { VaultWireValidator } from '../../validators/accounts-access/VaultWireValidator';
import type {
	VaultBrokerRoute as Route,
	VaultBrokerServerConfig
} from './VaultBrokerServerAdapter.types';
import {
	buildBrokerRoutes,
	closeBrokerListener as closeListener,
	readBrokerBody as readBody,
	sendBrokerJson as send
} from './vaultBrokerServerRoutes';

const wire = new VaultWireValidator();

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
		const { routes, phoneRoutes } = buildBrokerRoutes(config);
		this.routes = routes;
		this.phoneRoutes = phoneRoutes;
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

export type { VaultBrokerServerConfig } from './VaultBrokerServerAdapter.types';
