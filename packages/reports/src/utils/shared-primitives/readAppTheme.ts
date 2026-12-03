// @harness-uid u_e4ixbh3sxm
import type { AppTheme, AppThemeRoot } from './readAppTheme.types';

/** Each device keeps its own choice here. Both app.html boot scripts read the same key. */
export const appThemeKey: string = 'harness.theme';

/** The page colour of each theme. The `theme-color` meta carries it, and the Mac window and the
 *  iPhone shell paint it behind the page, so each value matches `--hx-color-background`. */
export const appThemeCanvas: Record<AppTheme, string> = { dark: '#0d1a26', light: '#f2f1eb' };

/** Dark unless this device chose light. Unreadable storage is the default, not an error. */
export function readAppTheme(storage?: Pick<Storage, 'getItem'>): AppTheme {
	try {
		return (storage ?? globalThis.localStorage)?.getItem(appThemeKey) === 'light'
			? 'light'
			: 'dark';
	} catch {
		return 'dark';
	}
}

export function applyAppTheme(
	theme: AppTheme,
	root: AppThemeRoot = globalThis.document.documentElement
): void {
	root.dataset.theme = theme;
	const meta = root.ownerDocument?.querySelector('meta[name="theme-color"]');
	if (meta) meta.content = appThemeCanvas[theme];
}

/** Keeps the choice on this device. False when it could not be saved and a reload would lose it. */
export function saveAppTheme(theme: AppTheme, storage?: Pick<Storage, 'setItem'>): boolean {
	try {
		const target = storage ?? globalThis.localStorage;
		if (!target) return false;
		target.setItem(appThemeKey, theme);
		return true;
	} catch {
		return false;
	}
}
