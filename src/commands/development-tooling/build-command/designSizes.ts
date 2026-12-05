// @harness-uid u_kw7hf3onif
import type { SizeName, ThemeName } from './designSizes.types';

export type { NarrowSize, SizeName, ThemeName } from './designSizes.types';

export const sizeNames: SizeName[] = ['desktop', 'tablet', 'phone'];
export const themeNames: ThemeName[] = ['light', 'dark'];

const widestPhone = 480;
const widestTablet = 1100;

/** Pure: which of the three sizes a screen this wide is. */
export function sizeName(width: number): SizeName {
	if (width <= widestPhone) return 'phone';
	return width <= widestTablet ? 'tablet' : 'desktop';
}

/** Pure: an artboard's theme override; a design without one draws no dark theme to judge. */
export const drawsDark = (html: string) => /\[\s*data-theme\s*=\s*["']?dark["']?\s*\]/i.test(html);

/** Pure: the artboard markup shown in a theme, set on its html element as the viewers set it. */
export function inTheme(html: string, theme: ThemeName): string {
	if (theme === 'light') return html;
	const tag = /<html\b[^>]*>/i.exec(html)?.[0];
	const dark = 'data-theme="dark"';
	if (!tag) return html.replace(/^\s*(?:<!doctype[^>]*>)?/i, (head) => `${head}<html ${dark}>`);
	const bare = tag.replace(/\s+data-theme\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '');
	return html.replace(tag, () => bare.replace(/^<html/i, `<html ${dark}`));
}

/** Pure: the dark twin of a plan picture or saved artboard: `main-0.png` is `main-0.dark.png`. */
export const darkFile = (file: string) => file.replace(/(\.[a-z]+)$/i, '.dark$1');

export const isDarkFile = (file: string) => /\.dark\.[a-z]+$/i.test(file);

/** Pure: the light name of a picture; a light name stays as it is. */
export const lightFile = (file: string) => file.replace(/\.dark(\.[a-z]+)$/i, '$1');

/** Pure: a file in the name of its theme. */
export const themedFile = (file: string, theme: ThemeName) =>
	theme === 'dark' ? darkFile(file) : file;

/** Pure: a project's html attributes in a theme: it declares the light one the designs are drawn in. */
export const themedAttributes = (attributes: string, theme: ThemeName = 'light') =>
	theme === 'dark' ? attributes.replace('"light"', '"dark"') : attributes;
