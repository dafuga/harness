// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { appStyleTokensConfig } from '../../../../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';

const defaultLightTokens = `:root {
	color-scheme: light;
	--hx-color-primary: #755200;
	--hx-color-primary-fill: #f3c33b;
	--hx-color-primary-contrast: #ffffff;
	--hx-color-error: #ad434b;
	--hx-color-error-fill: #d9373f;
	--hx-color-on-error: #ffffff;
	--hx-color-background: #f2efe3;
	--hx-color-surface: #f2f5fa;
	--hx-color-surface-raised: #e4e8ed;
	--hx-color-surface-card: #fafcfe;
	--hx-color-surface-card-line: #cfd6e0;
	--hx-color-control: #ffffff;
	--hx-color-text: #0d1a26;
	--hx-color-text-supporting: #3b4650;
	--hx-color-text-muted: #56606a;
	--hx-color-border: #d2d6dc;
	--hx-color-border-strong: #b2b8bf;
	--hx-color-selected: #0d1a2614;
	--hx-font-family-body: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}`;

const defaultDarkTokens = `:root[data-theme="dark"] {
	color-scheme: dark;
	--hx-color-primary: #f3c33b;
	--hx-color-primary-fill: #f3c33b;
	--hx-color-primary-contrast: #0d1a26;
	--hx-color-error: #f2545b;
	--hx-color-error-fill: #f2545b;
	--hx-color-on-error: #0d1a26;
	--hx-color-background: #0d1a26;
	--hx-color-surface: #101f2d;
	--hx-color-surface-raised: #14273a;
	--hx-color-surface-card: #14273a;
	--hx-color-surface-card-line: #2c4259;
	--hx-color-control: #14273a;
	--hx-color-text: #f2f5fa;
	--hx-color-text-supporting: #cbd5e1;
	--hx-color-text-muted: #8fa1b8;
	--hx-color-border: #1f3144;
	--hx-color-border-strong: #2c4259;
	--hx-color-selected: color-mix(in srgb, #f2f5fa 8%, transparent);
}`;

/** Load light-on-`:root` and dark-on-`:root[data-theme="dark"]` token sheets from the repo. */
export async function loadThemeTokens(root: string): Promise<{ light: string; dark: string }> {
	const [darkRaw, lightRaw] = await Promise.all([
		readFile(join(root, appStyleTokensConfig.tokenFile), 'utf8').catch(() => ''),
		readFile(join(root, appStyleTokensConfig.themeFile), 'utf8').catch(() => '')
	]);
	if (!darkRaw || !lightRaw) return { light: defaultLightTokens, dark: defaultDarkTokens };
	const light = lightRaw.replace(/:root\[data-theme=['"]light['"]\]/, ':root').trim();
	const dark = darkRaw.replace(/:root\b/, ':root[data-theme="dark"]').trim();
	const darkWithScheme = dark.replace(/\{/, '{\n\tcolor-scheme: dark;');
	return { light: `${darkRaw.trim()}\n${light}`, dark: darkWithScheme };
}
