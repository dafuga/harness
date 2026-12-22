import { expect, it } from 'vitest';
import { saveLastPlatform } from '../../../src/lib/projects-sessions/hub-home/PlatformsFactory';
import {
	hubScopeStorageKey,
	writeStoredScope
} from '../../../src/lib/projects-sessions/hub-home/hubScope';
import { recordOpenedItem } from '../../../src/lib/projects-sessions/hub-home/SearchFactory.storage';
import {
	saveAgentPreferences,
	saveNotificationPreferences,
	saveTaskPreferences
} from '../../../src/lib/projects-sessions/hub-home/SettingsFactory';

// remember-on-device holds preferences only. A new key is added here, and is never a token,
// a key or a session.
it('the app factories keep only these keys on the device', () => {
	const keys: string[] = [];
	const store = { getItem: () => null, setItem: (key: string) => void keys.push(key) };
	saveTaskPreferences('u', { split: true, layout: 'board' }, store);
	saveNotificationPreferences(
		'u',
		{ quiet: { enabled: false, start: '22:00', end: '08:00' }, digest: false },
		store
	);
	saveAgentPreferences('u', { defaultAgentId: null, defaultModel: null }, store);
	writeStoredScope(store, 'u', 'work');
	recordOpenedItem({ id: '1', kind: 'tasks', title: 't' }, [], store, { accountId: 'u' });
	saveLastPlatform('p', 'ios', store);
	expect(keys).toEqual([
		'harness.hub.taskPreferences.u',
		'harness.hub.notificationPreferences.u',
		'harness.hub.agentPreferences.u',
		hubScopeStorageKey('u'),
		'harness.hub.searchOpenedLast.u',
		'harness.hub.lastPlatform.p'
	]);
});
