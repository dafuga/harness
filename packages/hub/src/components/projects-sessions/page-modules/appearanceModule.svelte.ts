import {
	applyAppTheme,
	readAppTheme,
	saveAppTheme
} from '$reports/utils/shared-primitives/readAppTheme';
import type { AppTheme } from '$reports/utils/shared-primitives/readAppTheme.types';

/** The colours of this device. Dark until the browser has read what was chosen. */
export function appearanceModule() {
	let theme = $state<AppTheme>('dark');
	let saved = $state(true);
	return {
		get theme() {
			return theme;
		},
		get saved() {
			return saved;
		},
		start() {
			theme = readAppTheme();
		},
		choose(next: { theme: unknown }) {
			theme = next.theme === 'light' ? 'light' : 'dark';
			applyAppTheme(theme);
			saved = saveAppTheme(theme);
		}
	};
}
