// @harness-uid u_mwrs45xkqf
import { appThemeCanvas } from '../../../../../../reports/src/utils/shared-primitives/appTheme';
import type { ThemedWindow, NativeAppearance } from './followAppTheme.types';

/**
 * The Mac window follows the page's own theme through its `theme-color` meta, which the page sets
 * before its first paint and on every switch: the native title bar, menus and the colour behind
 * the page. Dark until the page says otherwise.
 */
export function followAppTheme(window: ThemedWindow, native: NativeAppearance): void {
	native.themeSource = 'dark';
	window.webContents.on('did-change-theme-color', (_event, color) => {
		if (!color) return;
		const light = color.toLowerCase() === appThemeCanvas.light;
		native.themeSource = light ? 'light' : 'dark';
		window.setBackgroundColor(color);
	});
}
