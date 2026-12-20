import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import type {
	E2eAllowedOrigin,
	E2eProfileName
} from '../../validators/verification-evidence/E2eConfig.types';
import { createGateControlServer } from './gateControlServer';
import { handleProxyConnect, handleProxyHttp } from './gateHttpHandler';
import type { GateRequestEnv, GateState } from './gateInternal.types';
import { readGateStateFile } from './gateStateFile';
import { getNetworkProfile, isScheduleOffline, seededRandom } from './networkProfiles';
import type {
	E2eNetworkGateOptions,
	FaultOriginConfig,
	NetworkGateStats,
	NetworkShapeRule
} from './networkProfiles.types';
import { SharedBandwidthLimiter } from './SharedBandwidthLimiter';

function emptyStats(profile: E2eProfileName, seed: number, offline: boolean): NetworkGateStats {
	return {
		profile,
		seed,
		offline,
		requests: 0,
		bytesDown: 0,
		bytesUp: 0,
		shaped: 0,
		dropped: 0,
		stalled: 0,
		hung: 0
	};
}

function listenOn(server: Server, host: string, port: number): Promise<number> {
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, host, () => {
			server.off('error', reject);
			resolve((server.address() as AddressInfo).port);
		});
	});
}

function closeServer(server: Server | null): Promise<void> {
	if (!server) return Promise.resolve();
	return new Promise((resolve) => server.close(() => resolve()));
}

function applyStateFile(gate: E2eNetworkGate, stateFile: string): void {
	const parsed = readGateStateFile(stateFile);
	if (parsed.offline) {
		gate.setOffline(true);
		return;
	}
	const current = gate.getStats();
	if (parsed.profile && (parsed.profile !== current.profile || parsed.seed !== current.seed)) {
		gate.setProfile(parsed.profile, parsed.seed);
	}
	gate.setOffline(false);
}

/** Loopback TCP/HTTP CONNECT network shaping gate with HTTP control plane and state-file watcher. */
export class E2eNetworkGate {
	private readonly opts: E2eNetworkGateOptions;
	private readonly activeSockets = new Set<Socket>();
	private readonly downLimiter: SharedBandwidthLimiter;
	private readonly upLimiter: SharedBandwidthLimiter;
	private readonly state: GateState;
	private proxyServer: Server | null = null;
	private controlServer: Server | null = null;
	private stateTimer: ReturnType<typeof setInterval> | null = null;
	public proxyPort = 0;
	public controlPort = 0;

	constructor(options: E2eNetworkGateOptions = {}) {
		this.opts = options;
		const profile = getNetworkProfile(options.profile ?? 'good-lte');
		const seed = options.seed ?? 1;
		this.downLimiter = new SharedBandwidthLimiter(profile.downBytesPerSec);
		this.upLimiter = new SharedBandwidthLimiter(profile.upBytesPerSec);
		this.state = {
			profile,
			seed,
			random: seededRandom(seed),
			offlineOverride: null,
			startedAtMs: Date.now(),
			rules: [],
			stats: emptyStats(profile.name, seed, profile.offline)
		};
	}

	isOffline(): boolean {
		if (this.state.offlineOverride !== null) return this.state.offlineOverride;
		return isScheduleOffline(this.state.profile, Date.now() - this.state.startedAtMs);
	}

	getStats(): NetworkGateStats {
		const { profile, seed, stats } = this.state;
		return { ...stats, profile: profile.name, seed, offline: this.isOffline() };
	}

	resetStats(): void {
		this.state.stats = emptyStats(this.state.profile.name, this.state.seed, this.isOffline());
	}

	setProfile(name: E2eProfileName, seed?: number): void {
		this.state.profile = getNetworkProfile(name);
		this.state.offlineOverride = null;
		this.state.startedAtMs = Date.now();
		if (seed !== undefined) this.state.seed = seed;
		this.state.random = seededRandom(this.state.seed);
		this.downLimiter.setRate(this.state.profile.downBytesPerSec);
		this.upLimiter.setRate(this.state.profile.upBytesPerSec);
		if (this.state.profile.offline) this.destroyActiveSockets();
	}

	setOffline(offline: boolean): void {
		this.state.offlineOverride = offline;
		if (offline) this.destroyActiveSockets();
	}

	setRules(rules: NetworkShapeRule[]): void {
		this.state.rules = [...rules];
	}

	setFaults(config: FaultOriginConfig): void {
		this.opts.onFaultsUpdate?.(config);
	}

	private destroyActiveSockets(): void {
		for (const socket of this.activeSockets) socket.destroy();
		this.activeSockets.clear();
	}

	private buildRequestEnv(): GateRequestEnv {
		const allowedOrigins: readonly E2eAllowedOrigin[] = this.opts.allowedOrigins ?? [];
		return {
			allowedOrigins,
			isOffline: () => this.isOffline(),
			getContext: () => ({
				profile: this.state.profile,
				random: this.state.random,
				downLimiter: this.downLimiter,
				upLimiter: this.upLimiter,
				stats: this.state.stats
			}),
			getRules: () => this.state.rules,
			trackSocket: (socket: Socket) => {
				this.activeSockets.add(socket);
				socket.once('close', () => this.activeSockets.delete(socket));
			}
		};
	}

	async start(): Promise<{ proxyPort: number; controlPort: number }> {
		const host = this.opts.host ?? '127.0.0.1';
		const env = this.buildRequestEnv();
		this.proxyServer = createServer((req, res) => handleProxyHttp(req, res, env));
		this.proxyServer.on('connect', (req, socket, head) =>
			handleProxyConnect(req, socket as Socket, head, env)
		);
		this.controlServer = createGateControlServer(this);
		this.proxyPort = await listenOn(this.proxyServer, host, this.opts.port ?? 18778);
		this.controlPort = await listenOn(this.controlServer, host, this.opts.controlPort ?? 18779);
		if (this.opts.stateFile) {
			const file = this.opts.stateFile;
			applyStateFile(this, file);
			this.stateTimer = setInterval(() => applyStateFile(this, file), 100);
		}
		return { proxyPort: this.proxyPort, controlPort: this.controlPort };
	}

	async stop(): Promise<void> {
		if (this.stateTimer) clearInterval(this.stateTimer);
		this.stateTimer = null;
		this.destroyActiveSockets();
		await Promise.all([closeServer(this.proxyServer), closeServer(this.controlServer)]);
		this.proxyServer = null;
		this.controlServer = null;
	}
}
