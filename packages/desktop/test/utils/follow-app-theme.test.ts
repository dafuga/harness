import { expect, test } from 'vitest';
import { followAppTheme } from '../../src/lib/development-tooling/desktop-initialization/initialize-desktop/followAppTheme';
import type { ThemedWindow } from '../../src/lib/development-tooling/desktop-initialization/initialize-desktop/followAppTheme.types';

test('the Mac window is dark until the page asks for light, and follows it back', () => {
	let changed: Parameters<ThemedWindow['webContents']['on']>[1] = () => {};
	const painted: string[] = [];
	const native = { themeSource: 'system' as 'system' | 'light' | 'dark' };
	followAppTheme(
		{
			webContents: { on: (_, listener) => (changed = listener) },
			setBackgroundColor: (color) => void painted.push(color)
		},
		native
	);
	expect(native.themeSource).toBe('dark');
	changed({}, '#F2EFE3');
	expect(native.themeSource).toBe('light');
	changed({}, null);
	changed({}, '#0d1a26');
	expect(native.themeSource).toBe('dark');
	expect(painted).toEqual(['#F2EFE3', '#0d1a26']);
});
