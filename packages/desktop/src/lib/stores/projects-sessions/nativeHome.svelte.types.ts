// @harness-uid u_f7d4pebcre
import type {
	HomeChatInput,
	HomeDeviceLogin,
	OpenHomeDeviceLogin,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { createNativeHomeStore } from './nativeHome.svelte';
import type { TrackerInboxSource } from '../../../models/development-tooling/TrackerInbox.types';

/** Where this device reads its Home from. A device with nothing to ask answers null. */
export interface NativeHomeReader {
	read(): Promise<OwnerHomeSnapshot | null | undefined>;
	openDeviceLogin?: OpenHomeDeviceLogin;
	startDeviceLogin?: HomeDeviceLogin;
	send?(input: HomeChatInput): Promise<HomeChatReceipt>;
	/** Pushes changes, and keeps the documents attached to a question. */
	inbox?: TrackerInboxSource;
}

export type NativeHomeStore = ReturnType<typeof createNativeHomeStore>;
