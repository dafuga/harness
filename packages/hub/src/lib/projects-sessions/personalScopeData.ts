import type { PersonalMockStore } from './personalMockStore';
import type { HubScope, PersonalScopeDataModule, SetScopeResult } from './personalScopeData.types';

const VALID_SCOPES: readonly HubScope[] = ['work', 'personal', 'both'];

function codedError(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function assertScope(scope: string): asserts scope is HubScope {
	if (!VALID_SCOPES.includes(scope as HubScope))
		codedError('MALFORMED_REQUEST', 'scope must be work, personal, or both');
}

/** Validates and updates the owner's active Hub scope in the personal store. */
export function setScopeData(store: PersonalMockStore | null, scope: string): SetScopeResult {
	assertScope(scope);
	if (!store) codedError('PERSONAL_UNAVAILABLE', 'Personal workspace store is unavailable');
	return { scope: store.setScope(scope) };
}

/** Reads the owner's personal workspace snapshot or returns the live empty fallback when allowed. */
export function readPersonalWorkspaceData(
	store: PersonalMockStore | null,
	allowLiveFallback = false
) {
	if (store) return store.snapshot();
	if (allowLiveFallback) {
		return {
			mock: false as const,
			scope: 'both' as const,
			agents: [] as [],
			drafts: [] as [],
			replyTasks: [] as [],
			reminders: [] as [],
			calendarItems: [] as [],
			chess: null
		};
	}
	codedError('PERSONAL_UNAVAILABLE', 'Personal workspace store is unavailable');
}

/** Binds reusable personal scope and workspace data operations to a store instance. */
export function personalScopeData(
	store: PersonalMockStore | null,
	options?: { allowLiveFallback?: boolean }
): PersonalScopeDataModule {
	return {
		setScope: (scope) => setScopeData(store, scope),
		readWorkspace: () => readPersonalWorkspaceData(store, options?.allowLiveFallback)
	};
}
