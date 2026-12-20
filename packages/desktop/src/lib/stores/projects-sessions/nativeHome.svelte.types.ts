// @harness-uid u_f7d4pebcre
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { createNativeHomeStore } from './nativeHome.svelte';
import type { DesktopBridge } from '../../../models/development-tooling/DesktopBridge.types';
import type { TrackerInboxSource } from '../../../models/development-tooling/TrackerInbox.types';

/** Where this device reads its Home from. A device with nothing to ask answers null. */
export interface NativeHomeReader {
	read(): Promise<OwnerHomeSnapshot | null | undefined>;
	send?(input: HomeChatInput): Promise<HomeChatReceipt>;
	/** Pushes changes, and keeps the documents attached to a question. */
	inbox?: TrackerInboxSource;
	personalTasks?: DesktopBridge['personalTasks'];
	design?: DesktopBridge['homeAskDesign'];
}

export type NativeHomeStore = ReturnType<typeof createNativeHomeStore>;
