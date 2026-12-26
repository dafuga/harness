// @harness-uid u_ydbpwntlfp
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearInterval, setInterval } from 'node:timers';
import { VaultBrokerServerAdapter } from '../../adapters/accounts-access/VaultBrokerServerAdapter';
import { PrivateBrowserAgentAdapter } from '../../adapters/execution-runtimes/PrivateBrowserAgentAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultAuditRepository } from '../../repositories/accounts-access/VaultAuditRepository';
import { VaultDeviceRepository } from '../../repositories/accounts-access/VaultDeviceRepository';
import type { VaultDevice } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import { VaultBrokerService } from '../../services/accounts-access/VaultBrokerService';
import { VaultLeaseKeeperService } from '../../services/accounts-access/VaultLeaseKeeperService';
import { PrivateBrowserPhoneService } from '../../services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserPhoneConfig } from '../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import { createOfferSigner } from './serve-credential-broker/createOfferSigner';
import { createPhoneSignIn } from './serve-credential-broker/createPhoneSignIn';
import { createPrivateGate } from './serve-credential-broker/createPrivateGate';
import { createPrivateViewer } from './serve-credential-broker/createPrivateViewer';
import { createViewerStream } from './serve-credential-broker/createViewerStream';
import type { ViewerStream } from './serve-credential-broker/createViewerStream.types';
import { lockBrowser } from './serve-credential-broker/lockBrowser';
import { createProfileUnlock } from './serve-credential-broker/createProfileUnlock';
import type {
	CredentialBrokerOptions,
	PrivateBrowserExecutorOptions,
	PrivateBrowserRuntime,
	PrivateBrowserTrust
} from './serveCredentialBroker.types';

/** Starts the broker on its Unix socket and sweeps leases every second until closed. */
export async function serveCredentialBroker(options: CredentialBrokerOptions) {
	const trust = JSON.parse(readFileSync(options.trust, 'utf8')) as { devices: VaultDevice[] };
	const executor = options.privateBrowserExecutor;
	const trusted = fileTrust(trust.devices, executor);
	const devices = new VaultDeviceRepository(trusted, options.origin);
	const phoneSignIn =
		executor?.phoneSignIn &&
		createPhoneSignIn({
			signIn: executor.phoneSignIn,
			devices,
			origin: options.origin,
			state: options.state,
			deviceId: executor.agent.deviceId
		});
	const audit = new VaultAuditRepository(join(options.state, 'audit'));
	const prepare = options.passwordConfig
		? (await import('./prepareCredentialPasswords')).prepareCredentialPasswords(
				options.passwordConfig,
				options.state
			)
		: undefined;
	const broker = new VaultBrokerService(devices, audit, Date.now, prepare);
	const keeper = new VaultLeaseKeeperService(broker, audit, join(options.state, 'run'));
	const privateBrowser = executor
		? await preparePrivateBrowser(executor, {
				devices,
				trusted,
				signOffer: createOfferSigner(options.state, options.origin),
				state: options.state
			})
		: undefined;
	const server = new VaultBrokerServerAdapter({
		broker,
		keeper,
		devices,
		privateBrowser: privateBrowser?.delivery,
		phoneSignIn,
		socketPath: options.socket
	});
	const ports = await listen(server, privateBrowser, options.privateBrowserExecutor?.phonePort);
	const timer = setInterval(
		() => keeper.sweep().forEach((plan) => options.onTeardown?.(plan)),
		1_000
	);
	timer.unref();
	let closing: Promise<void> | undefined;
	return {
		socket: options.socket,
		...ports,
		close: () => {
			clearInterval(timer);
			return (closing ??= close(server, privateBrowser));
		}
	};
}

/** With sign-in trust on, the file may not supply the private entry phone. */
function fileTrust(devices: VaultDevice[], executor?: PrivateBrowserExecutorOptions) {
	if (!executor?.phoneSignIn) return devices;
	return devices.filter(({ id }) => id !== executor.agent.deviceId);
}

async function preparePrivateBrowser(
	options: PrivateBrowserExecutorOptions,
	{ devices, trusted, signOffer, state }: PrivateBrowserTrust
): Promise<PrivateBrowserRuntime> {
	const pinned = trusted.some(
		({ id, role }) => id === options.agent.deviceId && role === 'approver'
	);
	if (!options.phoneSignIn && !pinned) {
		throw new ExpectedCliError('The private browser executor requires an enrolled approver.');
	}
	let stream: ViewerStream | undefined;
	const gate = createPrivateGate(options.cleanup, state, async () => {
		await viewer?.service.revoke();
		await stream?.release();
	});
	const viewer =
		options.viewer && createPrivateViewer(options.viewer, gate, options.agent.deviceId);
	if (!(await gate.recover())) {
		throw new ExpectedCliError('The private browser executor could not confirm browser recovery.');
	}
	const cardFormGuard =
		options.cardFormGuard ??
		(options.viewers && {
			readSnapshot: () => {
				if (!stream) throw new ExpectedCliError('Card form guard unavailable.');
				return stream.cardFormGuard.readSnapshot();
			},
			clearFields: () => stream?.cardFormGuard.clearFields?.() ?? Promise.resolve()
		});
	const entry = new PrivateBrowserPhoneService({
		devices,
		signOffer,
		gate,
		cardFormGuard,
		viewerGrant: viewerGrant(options, viewer?.grant, () => stream),
		submitField: options.submitField
	});
	const opened = async () => {
		stream?.opened();
		// Control of a browser that was lost ends here, and a gate it blocked gets another try.
		await gate.pause();
	};
	const trust = { devices, signOffer };
	const { profile, delivery } = createProfileUnlock(options, trust, entry, opened);
	await profile?.recover();
	stream = await joinViewers(options, { gate, profile, state });
	const agent = new PrivateBrowserAgentAdapter({
		...options.agent,
		gate,
		nativeEntry: { delivery: entry, reviewedField: options.reviewedField },
		viewerEntry: viewer,
		profile,
		viewers: stream?.agent
	});
	return { gate, delivery, agent, viewer, profile, stream };
}

async function joinViewers(
	{ viewers }: PrivateBrowserExecutorOptions,
	{ gate, profile, state }: Pick<PrivateBrowserRuntime, 'gate' | 'profile'> & { state: string }
): Promise<ViewerStream | undefined> {
	if (!viewers) return undefined;
	if (!profile) throw new ExpectedCliError('Viewers need the encrypted browser.');
	return createViewerStream(viewers, { gate, profile, state });
}

/** One code entry on the iPhone, for the older viewer and for a device at the relay. */
function viewerGrant(
	{ agent, viewers }: PrivateBrowserExecutorOptions,
	older: PrivateBrowserPhoneConfig['viewerGrant'],
	stream: () => ViewerStream | undefined
): PrivateBrowserPhoneConfig['viewerGrant'] {
	if (!older && !viewers) return undefined;
	const approve = async (code: string) => {
		if (await older?.approve(code)) return true;
		return (await stream()?.approve(code)) === true;
	};
	return { deviceId: agent.deviceId, approve };
}

async function listen(
	server: VaultBrokerServerAdapter,
	runtime?: PrivateBrowserRuntime,
	port?: number
) {
	try {
		await server.listen();
	} catch (error) {
		await runtime?.gate.close();
		throw error;
	}
	try {
		const viewerPort =
			runtime?.viewer && (await runtime.viewer.service.listen(runtime.viewer.port));
		const phonePort = port === undefined ? undefined : await server.listenPhone(port);
		await runtime?.agent.listen();
		runtime?.stream?.start();
		return { viewerPort, phonePort };
	} catch (error) {
		await close(server, runtime);
		throw error;
	}
}

async function close(server: VaultBrokerServerAdapter, runtime?: PrivateBrowserRuntime) {
	const [disposed, agent, vault, viewer] = await Promise.allSettled([
		runtime && lockBrowser(runtime),
		runtime?.agent.close(),
		server.close(),
		runtime?.viewer?.service.close()
	]);
	if (disposed.status === 'rejected' || disposed.value === false) {
		throw new ExpectedCliError('The private browser executor could not confirm browser disposal.');
	}
	if (agent.status === 'rejected') throw agent.reason;
	if (vault.status === 'rejected') throw vault.reason;
	if (viewer.status === 'rejected') throw viewer.reason;
}

export type { CredentialBrokerOptions } from './serveCredentialBroker.types';
