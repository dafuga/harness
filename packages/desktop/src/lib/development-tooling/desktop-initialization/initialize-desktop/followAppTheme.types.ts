// @harness-uid u_mwrs45xkqf
export interface ThemedWindow {
	webContents: {
		on(
			event: 'did-change-theme-color',
			listener: (event: unknown, color: string | null) => void
		): unknown;
	};
	setBackgroundColor(color: string): void;
}

export interface NativeAppearance {
	themeSource: 'system' | 'light' | 'dark';
}
