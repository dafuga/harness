import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { deviceName, acceptanceDevice } from '../../scripts/ios-acceptance-simulator';
import type { Device } from '../../scripts/ios-acceptance-simulator.types';

const UNIT = 'desktop.script.ios-acceptance-simulator';
export const UDID = '6D5A4E3C-2B1A-4F08-9C7D-1234567890AB';

// Fake simctl and sqlite3 in the temporary folder. They log each simctl call and print the
// fixture file named after the subcommand (list-devices.out, spawn.out, ...); *.fail makes them exit 1.
const FAKE_XCRUN = `#!/bin/sh
D=\${0%/*}
shift
KEY=$1
if [ "$1" = list ]; then KEY="list-$2"; fi
echo "$*" >> "$D/calls.log"
if [ -f "$D/$KEY.fail" ]; then exit 1; fi
if [ -f "$D/$KEY.out" ]; then /bin/cat "$D/$KEY.out"; fi
exit 0
`;

const FAKE_SQLITE = `#!/bin/sh
D=\${0%/*}
if [ -f "$D/sqlite3.fail" ]; then exit 1; fi
if [ -f "$D/sqlite3.out" ]; then /bin/cat "$D/sqlite3.out"; fi
exit 0
`;
const EXISTING: Device = { name: deviceName, udid: UDID, isAvailable: true };

export function listDevices(devices: Device[]): string {
	return JSON.stringify({ devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': devices } });
}

export function meta(symbol: string, state: string) {
	return { unitId: UNIT, symbol, state, evidence: 'examples-cases', file: `${state}.json` };
}

// Runs the body with PATH pointing only at the temporary folder, then removes the folder.
export function runIn<T>(files: Record<string, string>, body: (dir: string) => T) {
	const dir = mkdtempSync(join(tmpdir(), 'ios-acceptance-sim-'));
	try {
		const fakes = { xcrun: FAKE_XCRUN, sqlite3: FAKE_SQLITE };
		for (const [name, text] of Object.entries({ ...fakes, ...files })) {
			writeFileSync(join(dir, name), text, { mode: 0o755 });
		}
		vi.stubEnv('PATH', dir);
		const value = body(dir);
		const log = join(dir, 'calls.log');
		const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
		return { value, calls };
	} finally {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
		rmSync(dir, { recursive: true, force: true });
	}
}

test('Reuses the named device, erasing it before boot', () => {
	const files = { 'list-devices.out': listDevices([EXISTING]), 'getenv.out': '26.0\n' };
	const { value, calls } = runIn(files, () => acceptanceDevice());

	expect(value).toEqual({ udid: UDID, runtime: '26.0' });
	expect(calls).toEqual([
		'list devices -j',
		`shutdown ${UDID}`,
		`erase ${UDID}`,
		`boot ${UDID}`,
		`bootstatus ${UDID} -b`,
		`getenv ${UDID} SIMULATOR_RUNTIME_VERSION`
	]);

	recordExampleCases(meta('acceptanceDevice', 'reuses-the-named-device-erasing-it-before-boot'), [
		{ name: 'existing device by name is reused', input: { deviceName }, output: value },
		{ name: 'erase, boot and bootstatus run in order', input: { udid: UDID }, output: calls }
	]);
});

const resource = 'ceda20a2-28b3-4031-9e56-76449a455812';
const preview = 'https://proof-0zrebk.dafuga-harness.pages.dev';
const tab = '42ba0191-19b7-46cf-ac6a-f98b722ae1c8';
const target = 'A'.repeat(32);

function stubNavigation() {
	let url = 'about:blank#harness-' + tab;
	vi.stubGlobal(
		'WebSocket',
		class {
			static OPEN = 1;
			readyState = 1;
			close = vi.fn();
			onmessage?: (event: { data: string }) => void;
			send(raw: string) {
				const { method, id, params } = JSON.parse(raw);
				if (method === 'Page.navigate') url = params.url;
				const result =
					method === 'Page.navigate'
						? { frameId: 'frame' }
						: { frameTree: { frame: { id: 'frame', url } } };
				this.onmessage?.({ data: JSON.stringify({ id, result }) });
			}
		}
	);
	return () => url;
}
function fakeCommands(origin: string, pid: number, closed: string[]) {
	const approve = vi.fn(async () => true);
	const tool = ([, , action, , , last]: string[]) => {
		if (action === 'list')
			return listDevices([
				{ name: 'Harness run ' + resource, udid: UDID, state: 'Booted' } as Device
			]);
		if (action === 'spawn') return '';
		if (action === 'get_app_container') return '/fake/' + last;
		if (action === 'launch') return 'com.dafuga.harness: 25';
		throw new Error('Unexpected simulator command');
	};
	const execFileSync = (file: string, args: string[]) => {
		if (file === 'harness' && args.join(' ') === 'hygiene tab --persistent about:blank')
			return JSON.stringify({ resource: tab, target });
		if (file === 'harness' && args[1] === 'close') {
			closed.push(args[2]);
			return JSON.stringify({ closed: args[2] });
		}
		if (file === '/usr/bin/plutil')
			return (
				{
					HarnessHubOrigin: origin,
					CFBundleIdentifier: 'com.dafuga.harness',
					DTPlatformName: 'iphonesimulator'
				} as Record<string, string>
			)[args[1]];
		if (['/usr/bin/codesign', '/usr/bin/cmp', '/usr/bin/mkfifo'].includes(file)) return '';
		throw new Error('Unexpected host command');
	};
	vi.doMock('node:child_process', () => ({ execFileSync }));
	vi.doMock('../../scripts/ios-products', () => ({
		tool,
		builtProduct: () => '/debug',
		tried: vi.fn()
	}));
	vi.doMock('../../scripts/ios-acceptance-guards', async (importOriginal) => {
		const guards = await importOriginal<Record<string, unknown>>();
		return {
			...guards,
			approveInPreview: approve,
			packet: vi
				.fn()
				.mockResolvedValueOnce({
					pid,
					handoffId: 'h'.repeat(43),
					userCode: 'AAAA-BBBB',
					expiresAt: 'fixture'
				})
				.mockResolvedValueOnce({ signedIn: true })
		};
	});
	return approve;
}

test.runIf(process.platform === 'darwin').each([
	[preview, 25, true],
	[preview, 26, false],
	['https://other.example.org', 25, false]
] as const)(
	'managed preview checks origin %s and launch pid %i before approval',
	async (origin, pid, ok) => {
		const closed: string[] = [];
		const root = mkdtempSync(join(tmpdir(), 'managed-approval-'));
		const ledger =
			'../../../../src/commands/projects-sessions/tracker-hygiene-command/hygieneLedger';
		vi.resetModules();
		vi.stubEnv('HARNESS_TRACKER_NODE', 'daniel-primary-mbp');
		vi.doMock(ledger, () => ({
			hygieneDirectory: () => root,
			isClosing: () => false,
			readResource: (path: string) =>
				path === join(root, tab) ? { kind: 'tab', target } : { kind: 'simulator', udid: UDID }
		}));
		vi.doMock('node:fs', async (importOriginal) => ({
			...(await importOriginal<Record<string, unknown>>()),
			existsSync: (path: string) => path.endsWith('/ready'),
			openSync: () => 42,
			closeSync: vi.fn()
		}));
		try {
			const approve = fakeCommands(origin, pid, closed);
			const currentUrl = stubNavigation();
			const { previewMain } = await import('../../scripts/ios-acceptance-simulator');
			const action = previewMain(['--preview-owner', resource]);
			if (ok) await action;
			else await expect(action).rejects.toThrow('Preview approval refused');
			expect(currentUrl()).toBe(preview);
			expect(approve).toHaveBeenCalledTimes(ok ? 1 : 0);
			expect(closed).toEqual([tab]);
		} finally {
			for (const name of [
				ledger,
				'node:fs',
				'node:child_process',
				'../../scripts/ios-products',
				'../../scripts/ios-acceptance-guards'
			])
				vi.doUnmock(name);
			vi.unstubAllGlobals();
			vi.unstubAllEnvs();
			vi.resetModules();
			rmSync(root, { recursive: true, force: true });
		}
	}
);
