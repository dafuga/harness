// @harness-uid u_edfppauhtv
import type { HomeTasksPage } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import {
	DeviceConnectionService,
	RemoteFailure,
	remoteLimits,
	remotePatterns,
	type RemoteGrant,
	type RemoteKeyPair,
	type RemoteMethod,
	type RemoteSocket
} from '../../../../remote/src/index';
import type { BrowserApi } from '../../utils/browserApi';
import { browserClient, pairBrowserComputer } from './pairBrowserComputer';

function browserSocket(path: string): RemoteSocket {
	const url = new URL(path, location.href);
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	const socket = new WebSocket(url);
	const opened = new Promise<void>((resolve, reject) => {
		socket.addEventListener('open', () => resolve(), { once: true });
		const fail = () =>
			reject(new RemoteFailure('failed', 'Could not open the computer connection.'));
		socket.addEventListener('error', fail, { once: true });
		socket.addEventListener('close', fail, { once: true });
	});
	const ping = setInterval(() => {
		if (socket.readyState === WebSocket.OPEN) socket.send('ping');
	}, remoteLimits.pingMs);
	socket.addEventListener('close', () => clearInterval(ping), { once: true });
	return {
		opened,
		send: (text) => socket.send(text),
		close: (code) => socket.close(code),
		onMessage: (listener) =>
			socket.addEventListener('message', (event) => {
				if (typeof event.data === 'string') listener(event.data);
			}),
		onClose: (listener) => socket.addEventListener('close', (event) => listener(event.code))
	};
}

/** A browser connection to one Mac. The Hub cookie stays out of the wire client and URLs. */
export class BrowserComputerService {
	private connection: DeviceConnectionService | undefined;
	private ready: Promise<DeviceConnectionService> | undefined;
	private readonly cancel = new AbortController();

	constructor(
		private readonly api: BrowserApi,
		private readonly keys?: (hostId: string) => Promise<RemoteKeyPair>
	) {}

	async connect(hostId: string, lost: () => void): Promise<RemoteGrant['projects']> {
		const connection = await this.open(hostId, lost);
		try {
			const projects = await connection.wire.request<RemoteGrant['projects']>('listProjects');
			return projects.map(({ id, name }) => ({ id, name }));
		} catch (error) {
			this.close();
			throw error;
		}
	}

	/**
	 * The Home view this computer shares with the signed-in account. The connection stays open
	 * for the next read, and nothing is stored on the way.
	 */
	async home(hostId: string, lost: () => void): Promise<unknown> {
		try {
			this.ready ??= this.open(hostId, lost);
			return await (await this.ready).wire.request<unknown>('homeSnapshot');
		} catch (error) {
			this.close();
			throw error;
		}
	}

	/**
	 * One small request, on a connection kept for the next. A computer that answers with a refusal
	 * stays connected; the caller closes one that stopped answering.
	 */
	async request(
		hostId: string,
		method: RemoteMethod,
		input: { version: number } & Partial<HomeTasksPage> & { itemId?: string },
		lost: () => void
	): Promise<unknown> {
		this.ready ??= this.open(hostId, lost);
		return (await this.ready).wire.request<unknown>(method, input);
	}

	/** One answer or note for this computer's Tracker, on the connection `home` already opened. */
	async chat(message: object): Promise<unknown> {
		return this.homeRequest('homeChat', { ...message });
	}

	/** One Tracker document, over the same connection as the open ask that names it. */
	async readDocument(itemId: string, id: string): Promise<unknown> {
		return this.homeRequest('homeDocument', { itemId, id });
	}

	get offersPersonalTasks() {
		return this.connection?.wire.attachment?.methods.includes('personalTasks') === true;
	}

	async personalTasks(input: Record<string, unknown>) {
		if (!this.offersPersonalTasks) throw new RemoteFailure('offline');
		return this.homeRequest('personalTasks', input);
	}

	private async homeRequest(
		method: 'homeChat' | 'homeDocument' | 'personalTasks',
		input: Record<string, unknown>
	) {
		if (!this.ready) throw new RemoteFailure('offline');
		return (await this.ready).wire.request<unknown>(method, input);
	}

	private async open(hostId: string, lost: () => void): Promise<DeviceConnectionService> {
		if (!remotePatterns.hostId.test(hostId))
			throw new RemoteFailure('failed', 'Computer address is invalid.');
		const host = `/api/remote/hosts/${hostId}`;
		const { signal } = this.cancel;
		const credentials = await pairBrowserComputer(this.api, {
			host,
			hostId,
			signal,
			keys: this.keys
		});
		signal.throwIfAborted();
		const path = `${host}/connect/${credentials.deviceId}`;
		const connection = new DeviceConnectionService({
			credentials,
			client: browserClient,
			open: () => browserSocket(path)
		});
		this.connection = connection;
		connection.onStatus((state) => {
			if (state !== 'online' && !this.cancel.signal.aborted) lost();
		});
		try {
			await connection.connect();
			return connection;
		} catch (error) {
			this.close();
			throw error;
		}
	}

	close(): void {
		this.cancel.abort();
		this.connection?.close();
		this.connection?.wire.close();
		this.connection = undefined;
		this.ready = undefined;
	}
}
