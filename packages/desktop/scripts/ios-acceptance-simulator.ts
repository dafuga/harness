// @harness-uid u_bit6m3gnax
import {
	IosAcceptanceSimulatorError,
	type Runtime,
	type Device
} from './ios-acceptance-simulator.types';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { constants, existsSync, openSync, closeSync, unlinkSync } from 'node:fs';
import {
	hygieneDirectory,
	readResource,
	isClosing
} from '../../../src/commands/projects-sessions/tracker-hygiene-command/hygieneLedger';
import { approveInPreview, packet, managedPreview, privatePreview } from './ios-acceptance-guards';
import { builtProduct, tool, tried } from './ios-products';

/**
 * TEST ONLY. The simulator of the native acceptance run: one device of its own, by name, so
 * that no other simulator, and no app someone is looking at, is touched. It is erased before a
 * run, which also empties its Keychain, and shut down afterwards.
 */
export const deviceName = 'Harness Native Acceptance';
export const bundleId = 'com.dafuga.harness';

function simctl(...args: string[]): string {
	return tool(['xcrun', 'simctl', ...args]).trim();
}

function newestRuntime(): Runtime {
	const { runtimes } = JSON.parse(simctl('list', 'runtimes', '-j')) as { runtimes: Runtime[] };
	const usable = runtimes.filter((item) => item.isAvailable && item.identifier.includes('iOS'));
	const order = (item: Runtime) => item.version.split('.').map(Number);
	usable.sort((a, b) => order(b)[0] - order(a)[0] || order(b)[1] - order(a)[1]);
	if (usable[0]) return usable[0];
	throw new IosAcceptanceSimulatorError('No iOS simulator runtime is installed.');
}

function existing(): string | null {
	const listed = JSON.parse(simctl('list', 'devices', '-j')) as {
		devices: Record<string, Device[]>;
	};
	const found = Object.values(listed.devices)
		.flat()
		.find((item) => item.name === deviceName && item.isAvailable !== false);
	return found?.udid ?? null;
}

function created(): string {
	const runtime = newestRuntime();
	const phones = runtime.supportedDeviceTypes.filter((item) => item.productFamily === 'iPhone');
	const type = phones.find((item) => item.name === 'iPhone 17 Pro') ?? phones[0];
	if (!type) throw new IosAcceptanceSimulatorError('The newest runtime supports no iPhone.');
	return simctl('create', deviceName, type.identifier, runtime.identifier);
}

/** The device of the run, empty and booted. Only the device with this name is ever erased. */
export function acceptanceDevice(): { udid: string; runtime: string } {
	const udid = existing() ?? created();
	tried(['xcrun', 'simctl', 'shutdown', udid]);
	simctl('erase', udid);
	simctl('boot', udid);
	simctl('bootstatus', udid, '-b');
	return { udid, runtime: simctl('getenv', udid, 'SIMULATOR_RUNTIME_VERSION') };
}

export function install(udid: string, product: string): void {
	simctl('install', udid, product);
}

/** Starts the app again, ending the one that ran. Arguments reach the app as launch arguments. */
export function launch(udid: string, args: string[] = []): void {
	simctl('launch', '--terminate-running-process', udid, bundleId, ...args);
}

/**
 * What the system of this simulator answers when the app asks for the camera. It is set here so
 * that no prompt of the system has to be pressed: the run presses nothing the system draws.
 */
export function cameraAccess(udid: string, access: 'grant' | 'revoke'): void {
	simctl('privacy', udid, access, 'camera', bundleId);
}

export function running(udid: string): boolean {
	return simctl('spawn', udid, 'launchctl', 'list').includes(`UIKitApplication:${bundleId}`);
}

export function screenshot(udid: string, file: string): void {
	simctl('io', udid, 'screenshot', file);
}

/** Where WebKit's inspector of this simulator listens. */
export function inspectorSocket(udid: string): string {
	return simctl('getenv', udid, 'RWI_LISTEN_SOCKET');
}

/**
 * The access groups of the items the app keeps in the Keychain of this simulator, read from the
 * system's own database without opening an item: which groups exist, never what they hold.
 */
export function keychainGroups(udid: string): string[] {
	const folder = `Library/Developer/CoreSimulator/Devices/${udid}/data/Library/Keychains`;
	const database = resolve(homedir(), folder, 'keychain-2-debug.db');
	const query = `select distinct agrp from genp where agrp like '%${bundleId}%'`;
	const { code, output } = tried(['sqlite3', '-readonly', database, query]);
	if (code !== 0)
		throw new IosAcceptanceSimulatorError(
			'The Keychain database of the simulator could not be read.'
		);
	return output.split('\n').filter(Boolean);
}

export function shutdown(udid: string): void {
	tried(['xcrun', 'simctl', 'shutdown', udid]);
}

// Opt-in only: bun scripts/ios-acceptance-simulator.ts --preview-owner <hygiene resource UUID>
function checked(ok: unknown): asserts ok {
	if (!ok) throw new IosAcceptanceSimulatorError('Preview approval refused.');
}
function command(tool: string, ...args: string[]) {
	return execFileSync(tool, args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout: 15000
	}).trim();
}
function managedDevice(resource: string) {
	checked(
		process.platform === 'darwin' &&
			process.env.HARNESS_TRACKER_NODE === 'daniel-primary-mbp' &&
			/^[a-f0-9-]{36}$/.test(resource)
	);
	const root = hygieneDirectory();
	const entry = resolve(root, resource);
	const receipt = readResource(entry);
	checked(
		receipt.kind === 'simulator' &&
			receipt.udid &&
			!isClosing(root) &&
			!isClosing(entry) &&
			existsSync(resolve(entry, 'ready')) &&
			!existsSync(resolve(entry, 'closed'))
	);
	const { devices } = JSON.parse(simctl('list', 'devices', '-j'));
	checked(
		managedPreview(
			process.env.HARNESS_TRACKER_NODE,
			resource,
			receipt.udid,
			Object.values(devices).flat() as (Device & { state: string })[]
		)
	);
	return receipt.udid;
}
function signedPreview(udid: string) {
	checked(!running(udid));
	const installed = simctl('get_app_container', udid, bundleId, 'app');
	const debug = builtProduct('Debug');
	for (const app of [debug, installed]) {
		command('/usr/bin/codesign', '--verify', '--deep', '--strict', app);
		const field = (key: string) =>
			command('/usr/bin/plutil', '-extract', key, 'raw', '-o', '-', app + '/Info.plist');
		checked(
			field('HarnessHubOrigin') === privatePreview &&
				field('CFBundleIdentifier') === bundleId &&
				field('DTPlatformName') === 'iphonesimulator'
		);
	}
	command('/usr/bin/cmp', '-s', debug + '/App', installed + '/App');
	return simctl('get_app_container', udid, bundleId, 'data');
}
async function approveSimulator(resource: string, target: string) {
	const udid = managedDevice(resource);
	const nonce = randomUUID();
	const pipe = resolve(signedPreview(udid), 'tmp', nonce);
	command('/usr/bin/mkfifo', '-m', '600', pipe);
	let fd: number | undefined;
	try {
		fd = openSync(pipe, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
		const launched = simctl('launch', udid, bundleId, '-HarnessPreviewOwner', nonce);
		const { pid, handoffId, userCode, expiresAt } = await packet(fd);
		checked(
			Number.isSafeInteger(pid) &&
				pid > 0 &&
				launched === bundleId + ': ' + pid &&
				!existsSync(pipe)
		);
		checked(managedDevice(resource) === udid);
		checked(await approveInPreview(target, { handoffId, userCode, expiresAt }));
		checked((await packet(fd)).signedIn === true);
	} finally {
		if (fd !== undefined) closeSync(fd);
		if (existsSync(pipe)) unlinkSync(pipe);
	}
}
export async function previewMain([flag, resource, ...extra]: string[]) {
	checked(flag === '--preview-owner' && !!resource && extra.length === 0);
	managedDevice(resource);
	const tab = JSON.parse(command('harness', 'hygiene', 'tab', privatePreview));
	try {
		await approveSimulator(resource, tab.target);
	} finally {
		command('harness', 'hygiene', 'close', tab.resource);
	}
}
if (import.meta.main)
	void previewMain(process.argv.slice(2)).then(
		() => console.log('Private preview simulator signed in.'),
		() => {
			console.error('Private preview simulator approval incomplete.');
			process.exitCode = 1;
		}
	);
