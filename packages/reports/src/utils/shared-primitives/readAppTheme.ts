// @harness-uid u_e4ixbh3sxm
import type { AppTheme, AppThemeRoot, ThemePreference } from './readAppTheme.types';

/** Each device keeps its own choice here. Both app.html boot scripts read the same key. */
export const appThemeKey: string = 'harness.theme';

/** The page colour of each theme. The `theme-color` meta carries it, and the Mac window and the
 *  iPhone shell paint it behind the page, so each value matches `--hx-color-background`. */
export const appThemeCanvas: Record<AppTheme, string> = { dark: '#0d1a26', light: '#f2efe3' };

function stored(storage?: Pick<Storage, 'getItem'>): string | null {
	try {
		return (storage ?? globalThis.localStorage)?.getItem(appThemeKey) ?? null;
	} catch {
		return null;
	}
}

/** Whether the device itself asks for light colours; false where that cannot be asked. */
export function prefersLight(): boolean {
	try {
		return globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
	} catch {
		return false;
	}
}

/** @pure The theme a choice paints: "system" follows the device, anything else is itself. */
export function resolveThemePreference(
	preference: ThemePreference,
	systemLight: boolean
): AppTheme {
	if (preference === 'system') return systemLight ? 'light' : 'dark';
	return preference;
}

/** This device's choice, defaulting to dark. Unreadable storage is the default, not an error. */
export function readThemePreference(storage?: Pick<Storage, 'getItem'>): ThemePreference {
	const value = stored(storage);
	return value === 'light' || value === 'system' ? value : 'dark';
}

/** Dark unless this device chose light (or asked to follow a light system). */
export function readAppTheme(storage?: Pick<Storage, 'getItem'>): AppTheme {
	return resolveThemePreference(readThemePreference(storage), prefersLight());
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
export function saveThemePreference(
	preference: ThemePreference,
	storage?: Pick<Storage, 'setItem'>
): boolean {
	try {
		const target = storage ?? globalThis.localStorage;
		if (!target) return false;
		target.setItem(appThemeKey, preference);
		return true;
	} catch {
		return false;
	}
}

/** Keeps a fixed theme on this device. False when it could not be saved and a reload would lose it. */
export function saveAppTheme(theme: AppTheme, storage?: Pick<Storage, 'setItem'>): boolean {
	return saveThemePreference(theme, storage);
}
