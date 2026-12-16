// @harness-uid u_e4ixbh3sxm
export type AppTheme = 'dark' | 'light';

/** What this device chose: a fixed theme, or the system's own light/dark setting. */
export type ThemePreference = AppTheme | 'system';

export interface AppThemeRoot {
	dataset: Record<string, string | undefined>;
	ownerDocument?: { querySelector(selector: string): { content?: string } | null };
}
