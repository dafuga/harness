import type { Listener } from './desktop-startup.test.types';
import { beforeEach, expect, test, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
/** Electron as the main process sees it: app events, one window, its page and native dialogs. */
const state = vi.hoisted(() => {
	const listeners = () => {
		const map = new Map<string, Listener>();
		return { map, on: (event: string, listener: Listener) => void map.set(event, listener) };
	};
	const app = listeners(),
		windows: { contents: ReturnType<typeof listeners>; own: ReturnType<typeof listeners> }[] = [];
	return {
		app,
		windows,
		listeners,
		lock: vi.fn(() => true),
		setPath: vi.fn(),
		quit: vi.fn(),
		exit: vi.fn(),
		policy: vi.fn(),
		hasSwitch: vi.fn((_name: string) => false),
		on: vi.fn(app.on),
		ready: vi.fn(() => new Promise<void>(() => undefined)),
		choose: vi.fn(() => 0),
		host: { enabled: vi.fn(() => false), stop: vi.fn(async () => undefined) },
		transport: { close: vi.fn(async () => undefined) }
	};
});
/** A window as `new BrowserWindow()` makes it: its own events and those of its page. */
function browserWindow() {
	const window = { contents: state.listeners(), own: state.listeners() };
	state.windows.push(window);
	return {
		webContents: { on: window.contents.on, setWindowOpenHandler: vi.fn() },
		on: window.own.on,
		loadURL: vi.fn(async () => undefined),
		setBackgroundColor: vi.fn(),
		show: vi.fn()
	};
}
vi.mock('electron', () => ({
	app: {
		isPackaged: false,
		commandLine: { hasSwitch: state.hasSwitch, getSwitchValue: () => '/nonexistent/public.json' },
		setActivationPolicy: state.policy,
		exit: state.exit,
		requestSingleInstanceLock: state.lock,
		quit: state.quit,
		on: state.on,
		whenReady: state.ready,
		getPath: () => tmpdir(),
		setPath: state.setPath,
		getAppPath: () => tmpdir()
	},
	BrowserWindow: browserWindow,
	dialog: { showMessageBoxSync: state.choose, showOpenDialog: vi.fn() },
	ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
	nativeTheme: { themeSource: 'system' },
	powerMonitor: { on: vi.fn() },
	protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
	safeStorage: { isEncryptionAvailable: () => false },
	shell: { openExternal: vi.fn() }
}));
vi.mock('../src/services/networking-security/remote-host-service/RemoteHostService', () => ({
	RemoteHostService: function RemoteHostService() {
		return {
			devices: {},
			enabled: state.host.enabled,
			stop: state.host.stop,
			start: vi.fn(async () => undefined),
			onStatus: vi.fn(),
			suspend: vi.fn(),
			resume: vi.fn(),
			screen: vi.fn()
		};
	}
}));
vi.mock('../src/services/LocalTransportService', () => ({
	LocalTransportService: function LocalTransportService() {
		return {
			listen: vi.fn(async () => 4321),
			close: state.transport.close,
			bootstrap: vi.fn(),
			forget: vi.fn()
		};
	}
}));
beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
	state.app.map.clear();
	state.windows.length = 0;
	state.lock.mockReturnValue(true);
	state.hasSwitch.mockImplementation(() => false);
	state.ready.mockImplementation(() => new Promise<void>(() => undefined));
});
/** The app once its window is open, as a person meets it. */
async function started() {
	state.ready.mockImplementation(async () => undefined);
	await import('../src/lib/development-tooling/desktop-initialization/initialize-desktop/initializeDesktop');
	await vi.waitFor(() => expect(state.windows).toHaveLength(1));
	return state.windows[0];
}
const event = () => ({ preventDefault: vi.fn() });
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

// Only this case pays for a cold transform of the complete Electron main module graph.
test('only the first app instance reaches readiness and backend startup', async () => {
	const bundle = mkdtempSync(join(tmpdir(), 'desktop-signed-layout-'));
	const resources = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
	try {
		mkdirSync(join(bundle, 'Resources'));
		mkdirSync(join(bundle, 'Helpers'));
		writeFileSync(join(bundle, 'Helpers/HarnessKeychainMigration'), 'fixture');
		Object.defineProperty(process, 'resourcesPath', {
			configurable: true,
			value: join(bundle, 'Resources')
		});
		await import('../src/lib/development-tooling/desktop-initialization/initialize-desktop/initializeDesktop');
	} finally {
		if (resources) Object.defineProperty(process, 'resourcesPath', resources);
		else Reflect.deleteProperty(process, 'resourcesPath');
		rmSync(bundle, { recursive: true, force: true });
	}
	expect(state.lock).toHaveBeenCalledOnce();
	expect(state.ready).toHaveBeenCalledOnce();
	if (process.platform === 'darwin') {
		expect(
			state.setPath,
			'signed Mac startup keeps the existing desktop profile'
		).toHaveBeenCalledWith('userData', join(tmpdir(), 'harness-desktop'));
		expect(state.setPath.mock.invocationCallOrder[0]).toBeLessThan(
			state.lock.mock.invocationCallOrder[0]
		);
	}
	expect(state.lock.mock.invocationCallOrder[0]).toBeLessThan(
		state.ready.mock.invocationCallOrder[0]
	);
	expect(state.on.mock.calls.map(([event]) => event)).toContain('second-instance');
}, 15_000);

test('a second app instance quits before readiness or any backend can start', async () => {
	state.lock.mockReturnValue(false);
	await import('../src/lib/development-tooling/desktop-initialization/initialize-desktop/initializeDesktop');
	expect(state.quit).toHaveBeenCalledOnce();
	expect(state.ready).not.toHaveBeenCalled();
});

test('registering the private browser opens no window, takes no lock and starts no backend', async () => {
	const print = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
	state.ready.mockImplementation(async () => undefined);
	state.hasSwitch.mockImplementation((name) => name === 'harness-register-browser');
	await import('../src/lib/development-tooling/desktop-initialization/initialize-desktop/initializeDesktop');
	await vi.waitFor(() => expect(state.exit).toHaveBeenCalledWith(1));
	expect(print.mock.calls.flat().join('')).toContain('viewer-key printed');
	print.mockRestore();
	expect(state.policy).toHaveBeenCalledWith('prohibited');
	expect(state.lock).not.toHaveBeenCalled();
	expect(state.on).not.toHaveBeenCalled();
	expect(state.windows).toHaveLength(0);
});

test('a page that refuses to unload asks natively: Stay keeps it, Discard lets it go', async () => {
	const window = await started(),
		refused = window.contents.map.get('will-prevent-unload');
	expect(refused, 'unsaved work must reach a native Stay or Discard choice').toBeTypeOf('function');
	const stay = event();
	state.choose.mockReturnValueOnce(0);
	refused!(stay);
	expect(stay.preventDefault).not.toHaveBeenCalled();
	const discard = event();
	state.choose.mockReturnValueOnce(1);
	refused!(discard);
	expect(discard.preventDefault).toHaveBeenCalledOnce();
	const [, options] = state.choose.mock.calls[0] as unknown as [unknown, { buttons: string[] }];
	expect(options.buttons).toEqual(['Stay', 'Discard']);
});

test('quit ends the backend only after every window agreed to close', async () => {
	await started();
	const asked = event();
	state.app.map.get('before-quit')?.(asked);
	await settled();
	expect(asked.preventDefault).not.toHaveBeenCalled();
	expect(state.host.stop).not.toHaveBeenCalled();
	expect(state.transport.close).not.toHaveBeenCalled();
	const closing = event();
	state.app.map.get('will-quit')?.(closing);
	expect(closing.preventDefault).toHaveBeenCalledOnce();
	await vi.waitFor(() => expect(state.quit).toHaveBeenCalledOnce());
	expect(state.host.stop).toHaveBeenCalledOnce();
	expect(state.transport.close).toHaveBeenCalledOnce();
	const last = event();
	state.app.map.get('will-quit')?.(last);
	expect(last.preventDefault).not.toHaveBeenCalled();
	expect(state.host.stop).toHaveBeenCalledOnce();
});

test('closing the last window quits only when no phone depends on the computer', async () => {
	await started();
	state.host.enabled.mockReturnValueOnce(true);
	state.app.map.get('window-all-closed')?.();
	expect(state.quit).not.toHaveBeenCalled();
	state.app.map.get('window-all-closed')?.();
	expect(state.quit).toHaveBeenCalledOnce();
	expect(state.transport.close).not.toHaveBeenCalled();
});
