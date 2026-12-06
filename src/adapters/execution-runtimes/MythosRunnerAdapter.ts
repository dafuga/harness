// @harness-uid u_mtn3z43pb2
// @harness-uid u_p2h8l0r6h7
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { dockerHost } from './container-browser-adapter/dockerHost';
import type {
	MythosClaudeRunInput,
	MythosRunnerAdapterConfig,
	MythosRunnerHost,
	MythosRunnerStatus,
	MythosSetupOptions
} from './MythosRunnerAdapter.types';
import {
	MYTHOS_COLIMA_PROFILE,
	MYTHOS_PROXY_PORT,
	MYTHOS_RUNNER_CONTAINER,
	MYTHOS_VPN_CONTAINER,
	mythosColimaEndpoint,
	mythosColimaStartArgs
} from './mythos-runner-adapter/mythosRunnerArgs';
import {
	collectStream,
	isFullHost,
	listMythosContainers,
	readContainerCountry,
	readHostCountry,
	setupVpnAndRunner,
	wrapDockerHost
} from './mythos-runner-adapter/mythosRunnerHost';

const exec = promisify(execFile);

/** Manages the isolated Colima + Gluetun Canada VPN + Claude Code runner containers. */
export class MythosRunnerAdapter {
	private readonly profile: string;
	private readonly proxyPort: number;
	private readonly host: MythosRunnerHost;
	private readonly executeColima: (args: string[]) => Promise<void>;
	private readonly fetchHostCountry: () => Promise<string>;

	constructor(config: MythosRunnerAdapterConfig = {}) {
		this.profile = config.colimaProfile ?? MYTHOS_COLIMA_PROFILE;
		this.proxyPort = config.proxyPort ?? MYTHOS_PROXY_PORT;
		const endpoint = mythosColimaEndpoint(homedir());
		const base = config.host ?? dockerHost(endpoint);
		this.host = isFullHost(base) ? base : wrapDockerHost(base, endpoint);
		this.executeColima =
			config.executeColima ??
			((args) => exec('colima', args, { timeout: 600_000 }).then(() => undefined));
		this.fetchHostCountry = config.fetchHostCountry ?? readHostCountry;
	}

	async ensureVm(diskImage?: string): Promise<void> {
		const up = await this.executeColima(['status', this.profile]).then(
			() => true,
			() => false
		);
		if (up) return;
		await this.executeColima(mythosColimaStartArgs(diskImage)).catch(() => {
			throw new ExpectedCliError(`Could not start Colima profile ${this.profile}.`);
		});
	}

	async setup(options: MythosSetupOptions): Promise<MythosRunnerStatus> {
		await this.ensureVm(options.diskImage);
		await setupVpnAndRunner(this.host, options, this.proxyPort);
		return this.status();
	}

	async status(): Promise<MythosRunnerStatus> {
		const rows = await listMythosContainers(this.host);
		const vpn = rows.get(MYTHOS_VPN_CONTAINER);
		const runner = rows.get(MYTHOS_RUNNER_CONTAINER);
		const containerCountry = runner?.running
			? await readContainerCountry(this.host).catch(() => undefined)
			: undefined;
		return {
			colimaProfile: this.profile,
			vpnRunning: vpn?.running ?? false,
			runnerRunning: runner?.running ?? false,
			vpnImage: vpn?.image,
			runnerImage: runner?.image,
			containerCountry,
			hostCountry: await this.fetchHostCountry().catch(() => undefined),
			proxyUrl: `http://127.0.0.1:${this.proxyPort}`
		};
	}

	async verifyCanadaExit(): Promise<{ containerCountry: string; hostCountry?: string }> {
		const containerCountry = await readContainerCountry(this.host);
		if (containerCountry !== 'CA') {
			throw new ExpectedCliError(
				`Mythos runner exit country is ${containerCountry || 'unknown'}; expected CA.`
			);
		}
		return { containerCountry, hostCountry: await this.fetchHostCountry().catch(() => undefined) };
	}

	async verifyApiKey(apiKey: string): Promise<{ ok: boolean; country: string; status: number }> {
		await this.verifyCanadaExit();
		const stream = this.host.stream([
			'exec',
			'-i',
			MYTHOS_RUNNER_CONTAINER,
			'node',
			'/opt/mythos/entrypoint.mjs'
		]);
		return JSON.parse(
			await collectStream(stream, JSON.stringify({ apiKey, verifyKeyOnly: true }) + '\n')
		) as { ok: boolean; country: string; status: number };
	}

	async runClaude(input: MythosClaudeRunInput): Promise<number> {
		await this.verifyCanadaExit();
		const line =
			JSON.stringify({
				apiKey: input.apiKey,
				model: input.model,
				args: input.args,
				cwd: input.cwd
			}) + '\n';
		const { exitCode } = await this.host.execInteractive(
			MYTHOS_RUNNER_CONTAINER,
			['node', '/opt/mythos/entrypoint.mjs'],
			line
		);
		return exitCode;
	}

	async down(): Promise<void> {
		for (const name of [MYTHOS_RUNNER_CONTAINER, MYTHOS_VPN_CONTAINER]) {
			await this.host.docker(['rm', '--force', name]).catch(() => undefined);
		}
	}
}
