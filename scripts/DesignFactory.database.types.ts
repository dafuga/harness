// @harness-uid u_ebctvt6pzb
import type { Journaled, Persistence } from '../packages/engine/src/lib/development-tooling/runtime';
export type { RecordDatabase } from '../packages/engine/src/index';
interface Preferences {
	user: Record<string, boolean>;
	receipts: string[];
	history: string[];
}
export type SavedPreferences = Journaled<Preferences>;
export type PreferencePersistence = Persistence<Preferences>;
