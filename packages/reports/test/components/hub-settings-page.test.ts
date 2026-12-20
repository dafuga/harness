import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import {
	readTaskPreferences,
	saveTaskPreferences
} from '../../src/lib/projects-sessions/hub-home/SettingsFactory';
import SettingsPage from '../../src/components/projects-sessions/hub-home/SettingsPage.svelte';

test('scope icons and layout persist only for their signed-in account', () => {
	const values = new Map<string, string>();
	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		}
	};
	const prefs = { split: false, layout: 'list' as const };
	expect(saveTaskPreferences('a', prefs, storage)).toBe(true);
	expect(readTaskPreferences('a', storage)).toEqual(prefs);
	expect(readTaskPreferences('b', storage)).toEqual({ split: true, layout: 'board' });
	expect(saveTaskPreferences(undefined, prefs, storage)).toBe(false);
	expect(readTaskPreferences('a', { ...storage, getItem: () => '{' })).toEqual({
		split: true,
		layout: 'board'
	});
	expect(
		saveTaskPreferences('a', prefs, {
			...storage,
			setItem: () => {
				throw Error();
			}
		})
	).toBe(false);
});

test('Settings renders the selected layout and a labeled split control alongside appearance', () => {
	const { body } = render(SettingsPage, {
		props: { preferences: { split: false, layout: 'list' }, change: () => {}, saved: true }
	});
	expect(body).toContain('Split work and personal');
	expect(body).toContain('aria-checked="false"');
	expect(body).toMatch(/aria-pressed="true"[^>]*>\s*List/);
	expect(body).toContain('aria-label="Appearance"');
	expect(body).toContain('Colours');
	expect(body).toContain('Applies to this device only.');
	expect(body).not.toContain('Used on every device');
	expect(body).not.toContain('Daniel');
});
