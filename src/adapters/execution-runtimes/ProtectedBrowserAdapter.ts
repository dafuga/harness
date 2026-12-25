// @harness-uid u_xpkmgz5o54
import type { Duplex } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { VaultDevice } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import type { PrivateBrowserKind } from '../../services/execution-runtimes/PrivateBrowserSwitchService.types';
import type { ViewableBrowserContainer } from '../../services/execution-runtimes/PrivateBrowserUnlockService.types';
import type { ContainerBrowserHost } from './ContainerBrowserAdapter.types';
import type { ProtectedBrowserConfig } from './ProtectedBrowserAdapter.types';
import {
	containerBrowserArgs,
	containerBrowserName
} from './container-browser-adapter/containerBrowserArgs';
import { dockerHost } from './container-browser-adapter/dockerHost';

const unlockSocket = '/tmp/protected/phone.sock';
const viewSocket = '/tmp/protected/view.sock';
/** Written by the container once a browser is open, and removed while it changes. */
const openBrowser = '/tmp/protected/open';
const readyAttempts = 60;
const reopenAttempts = 180;

/**
 * Chrome in a container whose volume only ever holds ciphertext. The decrypted profile lives in
 * the container's memory, so stopping the container is what locks it.
 */
export class ProtectedBrowserAdapter implements ViewableBrowserContainer {
	readonly name: string;
	private readonly host: ContainerBrowserHost;

	constructor(
		private readonly config: ProtectedBrowserConfig,
		host?: ContainerBrowserHost
	) {
		this.name = containerBrowserName(config.profile);
		this.host = host ?? dockerHost({ socket: config.socket, config: config.dockerConfig });
	}

	async start(approver: VaultDevice, browser = this.config.browser): Promise<void> {
		await this.host.docker(this.runArgs(approver, browser));
		for (let attempt = 0; attempt < readyAttempts; attempt++) {
			const waiting = await this.inside('test', '-S', unlockSocket).then(
				() => true,
				() => false
			);
			if (waiting) return;
			await delay(250);
		}
		throw new ExpectedCliError('The protected browser did not ask for its unlock.');
	}

	connect(): Duplex {
		const target = `UNIX-CONNECT:${unlockSocket}`;
		return this.host.stream(['exec', '-i', this.name, 'socat', '-T8', 'STDIO', target]);
	}

	/** One private connection to the open browser's view. Both browsers answer the same requests. */
	view(): Duplex {
		return this.host.stream([
			'exec',
			'-i',
			this.name,
			'socat',
			'STDIO',
			`UNIX-CONNECT:${viewSocket}`
		]);
	}

	/**
	 * Closes the open browser, saves, and opens the other one in the same container. Full Chrome
	 * opens the same page. The light browser opens an empty one, as full Chrome's page is not known.
	 */
	async reopen(signal: AbortSignal): Promise<PrivateBrowserKind> {
		const wanted = (await this.browser()) === 'light' ? 'full' : 'light';
		signal.throwIfAborted();
		await this.host.docker(['kill', '--signal=USR1', this.name]);
		for (let attempt = 0; attempt < reopenAttempts; attempt++) {
			if ((await this.browser().catch(() => undefined)) === wanted) return wanted;
			if (!(await this.running())) break;
			await delay(250);
		}
		throw new ExpectedCliError('The protected browser could not open the page another way.');
	}

	async browser(): Promise<PrivateBrowserKind> {
		const open = await this.inside('cat', openBrowser);
		if (open === 'light' || open === 'full') return open;
		throw new ExpectedCliError('The protected browser is not open.');
	}

	async running(): Promise<boolean> {
		return (await this.state())?.running ?? false;
	}

	/** Docker's stop lets Chrome exit and the keeper save; exit code 0 means both happened. */
	async stop(): Promise<boolean> {
		if (!(await this.state())) return false;
		await this.host.docker(['stop', '--time=30', this.name], 60_000);
		const stopped = await this.state();
		await this.host.docker(['rm', '--force', this.name]);
		return stopped?.exitCode === 0;
	}

	private async state(): Promise<{ running: boolean; exitCode: number } | undefined> {
		const filter = `name=^/${this.name}$`;
		const found = await this.host.docker(['ps', '-aq', '--filter', filter]);
		if (!found) return undefined;
		const format = '{{.State.Running}} {{.State.ExitCode}}';
		const [running, code] = (
			await this.host.docker(['inspect', '--format', format, this.name])
		).split(' ');
		return { running: running === 'true', exitCode: Number(code) };
	}

	private inside(...command: string[]): Promise<string> {
		return this.host.docker(['exec', this.name, ...command], 5_000);
	}

	private runArgs(approver: VaultDevice, browser?: PrivateBrowserKind): string[] {
		const { config } = this;
		const confined = containerBrowserArgs({ profile: config.profile }, config.seccomp)
			.slice(0, -1)
			// A restart would begin a new unlock nobody asked for.
			.filter((arg) => !arg.startsWith('--restart='));
		return [
			...confined,
			...(config.network ? [`--network=${config.network}`] : []),
			'--read-only',
			'--tmpfs=/tmp:rw,nosuid,nodev,size=1g,mode=1777',
			`--env=PROFILE_DEVICE=${approver.id}`,
			`--env=PROFILE_BROKER=${config.broker}`,
			`--env=PROFILE_APPROVER=${approver.signingKey}`,
			...(approver.decisionKey ? [`--env=PROFILE_DECISION_KEY=${approver.decisionKey}`] : []),
			...(browser ? [`--env=PROFILE_BROWSER=${browser}`] : []),
			config.image
		];
	}
}

export type { ProtectedBrowserConfig } from './ProtectedBrowserAdapter.types';
