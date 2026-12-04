import { expect, test } from 'vitest';
import {
	appThemeKey,
	applyAppTheme,
	readAppTheme,
	saveAppTheme
} from '../../../src/utils/shared-primitives/readAppTheme';

const stored = (value: string | null) => ({ getItem: () => value });
const refuses = () => {
	throw new Error('storage is blocked');
};

test.each([
	[null, 'dark'],
	['dark', 'dark'],
	['light', 'light'],
	['LIGHT', 'dark'],
	['system', 'dark']
])('a device holding %s shows the %s theme', (value, theme) => {
	expect(readAppTheme(stored(value))).toBe(theme);
});

test('unreadable storage is the dark default and an unsaved choice is reported', () => {
	expect(readAppTheme({ getItem: refuses })).toBe('dark');
	expect(saveAppTheme('light', { setItem: refuses })).toBe(false);
});

test('the choice is saved under the key the boot scripts read', () => {
	const saved: string[][] = [];
	expect(saveAppTheme('light', { setItem: (key, value) => void saved.push([key, value]) })).toBe(
		true
	);
	expect(saved).toEqual([[appThemeKey, 'light']]);
});

test.each([
	['light', '#f2f1eb'],
	['dark', '#0d1a26']
] as const)('applying %s marks the root and tells the shell its page colour', (theme, color) => {
	const meta = { content: '' };
	const root = { dataset: {}, ownerDocument: { querySelector: () => meta } };
	applyAppTheme(theme, root);
	expect(root.dataset).toEqual({ theme });
	expect(meta.content).toBe(color);
});
