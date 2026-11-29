// @harness-uid u_e4ixbh3sxm
export type AppTheme = 'dark' | 'light';

export interface AppThemeRoot {
	dataset: Record<string, string | undefined>;
	ownerDocument?: { querySelector(selector: string): { content?: string } | null };
}
