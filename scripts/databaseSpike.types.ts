import type { Journaled, Persistence } from '../packages/engine/src/runtime.ts';
export type { RecordDatabase } from '../packages/engine/src/index.ts';
interface Preferences {
	user: Record<string, boolean>;
	receipts: string[];
	history: string[];
}
export type SavedPreferences = Journaled<Preferences>;
export type PreferencePersistence = Persistence<Preferences>;
