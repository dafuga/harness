// @harness-uid u_zbflrtevgf
import { app, powerMonitor, safeStorage } from 'electron';
import { resolve } from 'node:path';
import type { HomeAnswerOrigin } from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import type { DesktopRemoteOptions } from './desktopRemote.types';
import { RemoteHostService } from '../../../../services/networking-security/remote-host-service/RemoteHostService';
import { RemoteLifecycleService } from '../RemoteLifecycleService';
import { PersonalTasksStoreAdapter } from '../../../../adapters/networking-security/PersonalTasksStoreAdapter';
import { NativeSessionAdapter } from '../../../../adapters/networking-security/NativeSessionAdapter';
import { RelaySocketAdapter } from '../../../../adapters/networking-security/RelaySocketAdapter';
import { RemoteHostStoreAdapter } from '../../../../adapters/networking-security/RemoteHostStoreAdapter';
import { RemoteRegistrationAdapter } from '../RemoteRegistrationAdapter';
import {
	liveQuotaSources,
	startQuotaRefresh
} from '../tracker-overview-publisher/liveQuotaSources';
import { createHomeChatWriter } from '../tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads, shareHomeSources } from '../tracker-overview-publisher/createHomeReads';
import { createLocalProjectPartsReader } from '../tracker-overview-publisher/readLocalProjectParts';
import { createHomeSnapshotReader } from '../tracker-overview-publisher/createHomeSnapshotReader';
import { readLocalAttachment } from '../tracker-overview-publisher/readLocalAttachment';

function phoneWriteConfig() {
	const device = process.env.HARNESS_TRACKER_PHONE_WRITE_DEVICE?.trim();
	const token = process.env.HARNESS_TRACKER_PHONE_WRITE_TOKEN;
	return device && token ? { device, token } : undefined;
}

function startRemoteLifecycle(
	remote: RemoteHostService,
	screen: { locked?: boolean },
	cancelLocal: DesktopRemoteOptions['cancelLocal']
) {
	const lifecycle = new RemoteLifecycleService({
		power: { on: (event, listener) => powerMonitor.on(event as 'suspend', listener) },
		host: remote,
		cancelLocal,
		screen: (locked) => ((screen.locked = locked), remote.screen(locked))
	});
	lifecycle.start();
	return lifecycle;
}

/** Owns the Mac's relay connection and power events for the lifetime of the main process. */
export function desktopRemote(options: DesktopRemoteOptions) {
	const { directory, origin, sessionFile, stores } = options;
	if (app.isPackaged) startQuotaRefresh();
	const hosted = new NativeSessionAdapter(sessionFile, safeStorage),
		registration = new RemoteRegistrationAdapter({ origin, credentials: () => hosted.read() }),
		sockets = new RelaySocketAdapter(),
		screen: { locked?: boolean } = {};
	const home = createHomeSnapshotReader(
		process.env.HARNESS_HUB_HOME_PROVIDER_FILE,
		liveQuotaSources()
	);
	const shared = shareHomeSources();
	const writeChat = createHomeChatWriter();
	const homeChat: typeof writeChat = (input, origin) =>
		writeChat(input, origin).finally(() => shared.expire());
	const store = new PersonalTasksStoreAdapter(
		resolve(directory, 'personal-tasks.enc'),
		safeStorage
	);
	const personalTasks = ownerTaskHandler({
		env: process.env,
		platform: process.platform,
		origin,
		active: (): string | undefined => remote.account.ownerId,
		read: () => hosted.read(),
		request: (owner, input) => store.request(owner, input)
	});
	const remote: RemoteHostService = new RemoteHostService({
		store: new RemoteHostStoreAdapter({
			file: resolve(directory, 'remote.enc'),
			encryption: safeStorage
		}),
		accountOnly: true,
		register: (input, ownerId) => registration.register(input, ownerId),
		unregister: (hostId, ownerId) => registration.unregister(hostId, ownerId),
		open: (url, headers) => sockets.open(url, headers),
		shared: {
			...stores,
			home,
			personalTasks,
			homeReads: createHomeReads(fetch, shared, createLocalProjectPartsReader(stores)),
			homeChat: (input, platform) => homeChat(input, linkedAnswerOrigin(platform)),
			homeDocument: ({ itemId, id }) => readLocalAttachment({ itemId, id }, fetch, 'open-ask'),
			trackerPhone: process.env.HARNESS_TRACKER_PHONE_DEVICE?.trim(),
			trackerWrite: phoneWriteConfig()
		},
		locked: () => screen.locked
	});
	remote.onStatus(options.onStatus);
	const lifecycle = startRemoteLifecycle(remote, screen, options.cancelLocal);
	return { remote, lifecycle, home, homeChat, personalTasks };
}

function linkedAnswerOrigin(platform: string): HomeAnswerOrigin {
	if (platform === 'ios') return 'iphone';
	return platform === 'web' ? 'web' : 'paired-device';
}

/** Only an explicitly designated publisher may offer the private device method. */
export function ownerTaskHandler(options: {
	env: NodeJS.ProcessEnv;
	platform: string;
	origin?: string;
	active: () => string | undefined;
	read: () => Promise<{ origin: string; principalId: string } | null>;
	request: (owner: string, input: unknown) => Promise<unknown>;
}) {
	const { env, origin, platform, active, read, request } = options;
	const owner = env.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim();
	if (
		platform !== 'darwin' ||
		env.HARNESS_HUB_PERSONAL_TASKS_PRIMARY !== '1' ||
		env.HARNESS_TRACKER_OVERVIEW_PUBLISH !== '1' ||
		!owner ||
		!origin?.startsWith('https://')
	)
		return;
	const authorized = async () => {
		const current = await read();
		return active() === owner && current?.origin === origin && current.principalId === owner;
	};
	return async (input: Record<string, unknown>) => {
		const unavailable = { version: 1, status: 'unavailable' };
		try {
			if (!(await authorized())) return unavailable;
			const result = await request(JSON.stringify([origin, owner]), input);
			return (await authorized()) ? result : unavailable;
		} catch {
			return unavailable;
		}
	};
}
