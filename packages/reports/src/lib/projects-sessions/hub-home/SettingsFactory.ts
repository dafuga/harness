import type { HubScopeStore } from './hubScope.types';

export type TaskPreferences = { split: boolean; layout: 'board' | 'list' };
const key = (account: string) => 'harness.hub.taskPreferences.' + account;
export function readTaskPreferences(account?: string, store?: HubScopeStore): TaskPreferences {
	const defaults: TaskPreferences = { split: true, layout: 'board' };
	if (!account) return defaults;
	try {
		const saved = JSON.parse((store ?? localStorage).getItem(key(account)) ?? 'null');
		return {
			split: typeof saved?.split === 'boolean' ? saved.split : true,
			layout: saved?.layout === 'list' ? 'list' : 'board'
		};
	} catch {
		return defaults;
	}
}
export function saveTaskPreferences(
	account: string | undefined,
	value: TaskPreferences,
	store?: HubScopeStore
) {
	if (!account) return false;
	try {
		(store ?? localStorage).setItem(
			key(account),
			JSON.stringify({ split: value.split, layout: value.layout })
		);
		return true;
	} catch {
		return false;
	}
}
