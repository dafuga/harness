// @harness-uid u_ydbpwntlfp
import { lstatSync, realpathSync, rmSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { relayOrigin } from '../../../../packages/remote/src/utils/networking-security/relayOrigin';
import { VaultPeerAdapter } from '../../../adapters/accounts-access/VaultPeerAdapter';
import { ProtectedBrowserAdapter } from '../../../adapters/execution-runtimes/ProtectedBrowserAdapter';
import { openSqlite } from '../../../adapters/development-tooling/openSqlite';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type {
	PrivateBrowserDriver,
	PrivateBrowserExecutorOptions,
	PrivateBrowserViewers
} from '../serveCredentialBroker.types';

/** Load operator-pinned browser callbacks, keeping peer checks and the process lock in Harness. */
export async function loadPrivateBrowserDriver(
	path: string | undefined,
	uid: string | undefined,
	brokerSocket: string
): Promise<{ executor: PrivateBrowserExecutorOptions; release(): void } | undefined> {
	if (path === undefined && uid === undefined) return undefined;
	if (!path) throw new ExpectedCliError('Private browser requires a reviewed driver.');
	const { agentUid, executorUid } = executorRoles(uid);
	const driver = await readDriver(path, agentUid);
	const peer = loadPeer(driver.peerBinary, agentUid);
	const {
		agentSocket,
		deviceId,
		reviewedRead,
		cleanup,
		reviewedField,
		submitField,
		cardFormGuard,
		viewer
	} = driver;
	validateAgentSocket(agentSocket, brokerSocket, executorUid);
	const container = driver.protectedBrowser && new ProtectedBrowserAdapter(driver.protectedBrowser);
	const viewers = viewersOf(driver.viewerRelay, container);
	const release = lockExecutor(agentSocket);
	try {
		removeStaleSocket(agentSocket, executorUid);
		return {
			executor: {
				agent: {
					socketPath: agentSocket,
					agentUid,
					deviceId,
					reviewedRead,
					peerUid: (socket) => peer.uid(socket)
				},
				cleanup,
				reviewedField,
				submitField,
				cardFormGuard,
				viewer,
				phonePort: driver.phonePort,
				phoneSignIn: driver.phoneSignIn && { subject: driver.phoneSignIn.subject },
				container,
				viewers
			},
			release
		};
	} catch (error) {
		release();
		throw error;
	}
}

function viewersOf(
	relay: PrivateBrowserDriver['viewerRelay'],
	browser?: ProtectedBrowserAdapter
): PrivateBrowserViewers | undefined {
	if (!relay) return undefined;
	const { origin, name } = relay;
	const named = typeof name === 'string' && name.length > 0 && name.length <= 80;
	if (!browser || !named || relayOrigin(origin) !== origin) {
		throw new ExpectedCliError('Viewers need the encrypted browser, a name and a relay origin.');
	}
	return { origin, name, browser };
}

function executorRoles(uid: string | undefined) {
	if (process.versions.bun) {
		throw new ExpectedCliError(
			'Run the private browser executor with the Node-target Harness bundle.'
		);
	}
	const agentUid = /^\d+$/u.test(uid ?? '') ? Number(uid) : NaN;
	const executorUid = process.getuid?.();
	if (
		!Number.isSafeInteger(agentUid) ||
		agentUid <= 0 ||
		!executorUid ||
		agentUid === executorUid
	) {
		throw new ExpectedCliError('Private browser requires distinct non-root UIDs.');
	}
	return { agentUid, executorUid };
}

async function readDriver(path: string, agentUid: number): Promise<PrivateBrowserDriver> {
	validateInstallFile(path, agentUid, '.mjs');
	try {
		const { default: driver } = (await import(pathToFileURL(path).href)) as {
			default?: PrivateBrowserDriver;
		};
		if (isDriver(driver)) return driver;
	} catch {
		// An import failure can include driver internals. Report a fixed diagnostic.
	}
	throw new ExpectedCliError('Could not load the reviewed private browser driver.');
}

function isDriver(driver: PrivateBrowserDriver | undefined): driver is PrivateBrowserDriver {
	return Boolean(
		driver &&
		typeof driver.agentSocket === 'string' &&
		typeof driver.peerBinary === 'string' &&
		typeof driver.deviceId === 'string' &&
		driver.deviceId &&
		[
			driver.reviewedRead,
			driver.reviewedField,
			driver.submitField,
			driver.cleanup?.revokeInput,
			driver.cleanup?.disposeForm,
			driver.cleanup?.verifyResult
		].every((callback) => typeof callback === 'function')
	);
}

function loadPeer(path: string, agentUid: number): VaultPeerAdapter {
	validateInstallFile(path, agentUid, '.node');
	try {
		return new VaultPeerAdapter({ binary: path });
	} catch {
		throw new ExpectedCliError('Could not load the private browser kernel peer binding.');
	}
}

function validateInstallFile(path: string, agentUid: number, extension: string): void {
	try {
		const file = lstatSync(path);
		if (
			isAbsolute(path) &&
			path.endsWith(extension) &&
			realpathSync(path) === path &&
			file.isFile() &&
			file.uid !== agentUid &&
			(file.mode & 0o022) === 0
		) {
			validateDirectories(dirname(path), file.uid);
			return;
		}
	} catch {
		// Fail closed on missing, writable or replaced installation files.
	}
	throw new ExpectedCliError(
		'Private browser driver files must be protected and use canonical paths.'
	);
}

function validateDirectories(path: string, owner: number): void {
	for (let current = path; ; current = dirname(current)) {
		const entry = lstatSync(current);
		const writable = (entry.mode & 0o022) !== 0;
		const systemSticky = entry.uid === 0 && (entry.mode & 0o1000) !== 0;
		if (
			!entry.isDirectory() ||
			(entry.uid !== owner && entry.uid !== 0) ||
			(writable && !systemSticky)
		) {
			throw new ExpectedCliError('Private browser directory is not protected.');
		}
		if (dirname(current) === current) return;
	}
}

function validateAgentSocket(path: string, brokerSocket: string, owner: number): void {
	try {
		const directory = dirname(path);
		const parent = lstatSync(directory);
		if (
			isAbsolute(path) &&
			Buffer.byteLength(path) <= 103 &&
			realpathSync(directory) === directory &&
			directory !== realpathOrOriginal(dirname(brokerSocket)) &&
			parent.uid === owner
		) {
			validateDirectories(directory, owner);
			return;
		}
	} catch {
		// The socket must be in a separately provisioned executor directory.
	}
	throw new ExpectedCliError(
		'Private browser requires a separate executor-owned agent socket directory.'
	);
}

function realpathOrOriginal(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

function lockExecutor(socketPath: string): () => void {
	const lock = openSqlite(`${socketPath}.lock`);
	try {
		lock.exec('BEGIN IMMEDIATE');
		return () => lock.close();
	} catch {
		lock.close();
		throw new ExpectedCliError(
			'The private browser executor is already running or cannot lock its socket.'
		);
	}
}

function removeStaleSocket(path: string, uid: number): void {
	const entry = lstatSync(path, { throwIfNoEntry: false });
	if (!entry) return;
	if (!entry.isSocket() || entry.uid !== uid) {
		throw new ExpectedCliError('The private browser agent socket path is already in use.');
	}
	rmSync(path);
}
