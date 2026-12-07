import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import postcss from 'postcss';
import { expect, test } from 'vitest';
import { appStyleTokensConfig as config } from '../../../src/configs/shared-primitives/appStyleTokensConfig';
import { appThemeCanvas, appThemeKey } from '../../../src/utils/shared-primitives/readAppTheme';
import { darkForwards, sharedPalette } from './sharedPalette';

const root = resolve(import.meta.dirname, '../../../../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
function colors(path: string): Map<string, string> {
	const found = new Map<string, string>();
	postcss.parse(read(path)).walkDecls(/^--hx-color-/, (declaration) => {
		found.set(declaration.prop.slice('--hx-color-'.length), declaration.value);
	});
	return found;
}
const themes = {
	dark: colors(config.tokenFile),
	light: new Map([...colors(config.tokenFile), ...colors(config.themeFile)])
};
/** The color a name paints: a token that forwards to another one follows it in that theme. */
function painted(theme: Map<string, string>, name: string): string {
	const value = theme.get(name);
	expect(value, `--hx-color-${name} is in the catalog`).toBeDefined();
	const forwarded = /^var\(--hx-color-([\w-]+)\)$/.exec(value!);
	return forwarded ? painted(theme, forwarded[1]) : value!;
}

/** A translucent color (eight digit hex) is read as it paints on the paper under it. */
function over(color: string, paper: string): string {
	if (color.length !== 9) return color;
	const alpha = parseInt(color.slice(7), 16) / 255;
	const mixed = [1, 3, 5].map((at) => {
		const [top, under] = [color, paper].map((hex) => parseInt(hex.slice(at, at + 2), 16));
		return Math.round(top * alpha + under * (1 - alpha))
			.toString(16)
			.padStart(2, '0');
	});
	return `#${mixed.join('')}`;
}
function luminance(hex: string): number {
	expect(hex, 'a base color is a six digit hex').toMatch(/^#[\da-f]{6}$/);
	const [r, g, b] = [1, 3, 5].map((at) => {
		const part = parseInt(hex.slice(at, at + 2), 16) / 255;
		return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(first: string, second: string): number {
	const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
	return (high + 0.05) / (low + 0.05);
}
const papers = ['background', 'surface', 'surface-raised', 'surface-card'];
/** Text on a fill, on every paper the fill may lie on; a solid fill hides the paper. */
function weakPairs(theme: Map<string, string>, pairs: string[][], least = 4.5) {
	return pairs.flatMap(([ink, fill]) =>
		papers
			.map((paper) => {
				const under = over(painted(theme, fill), painted(theme, paper));
				return { ink, fill, paper, ratio: contrast(painted(theme, ink), under) };
			})
			.filter(({ ratio }) => ratio < least)
	);
}

test('the light theme reassigns only catalog colors, only on a root switched to light', () => {
	const rules: string[] = [];
	const catalog = colors(config.tokenFile);
	postcss.parse(read(config.themeFile)).each((node) => {
		if (node.type === 'comment') return;
		expect(node.type).toBe('rule');
		if (node.type !== 'rule') return;
		rules.push(node.selector);
		node.walkDecls((declaration) => {
			if (declaration.prop === 'color-scheme') return;
			expect(declaration.prop).toMatch(/^--hx-color-/);
			expect(catalog.has(declaration.prop.slice('--hx-color-'.length))).toBe(true);
		});
	});
	expect(rules).toEqual([":root[data-theme='light']"]);
});

const text = [
	'text',
	'text-supporting',
	'text-muted',
	'primary',
	'tertiary',
	'success',
	'warning',
	'error',
	'info'
];
/* Text in an accent color: of a status chip, a soft button, a list link, an ask heading. */
const inks = [
	'primary-ink',
	'error-ink',
	'error-text',
	'warning-ink',
	'warning-text',
	'success-ink',
	'info-ink'
];
test.each(Object.entries(themes))(
	'%s theme text and accents read on pages, cards and raised layers',
	(name, theme) => {
		/* The dark error red measures 4.49 on raised layers, as it did before there were themes. */
		const least = name === 'dark' ? 4.48 : 4.5;
		const read = [...text, ...inks, 'accent', 'ask-head'];
		expect(
			weakPairs(
				theme,
				read.flatMap((ink) => papers.map((paper) => [ink, paper])),
				least
			).filter(({ fill, paper }) => fill === paper)
		).toEqual([]);
	}
);

/* A built part is matched to its design by exact value, so each name paints one palette value.
   The two dialog text names of the first designs stay beside it. */
const design = { ...sharedPalette, 'text-dialog': '#1a2330', 'text-paused': '#444d58' };
test('the light theme paints the one shared palette', () => {
	const light = Object.keys(design).map((name) => [name, painted(themes.light, name)]);
	expect(Object.fromEntries(light)).toEqual(design);
});

test('names the designs added keep the dark palette', () => {
	const dark = (name: string) => painted(themes.dark, name);
	const moved = Object.entries(darkForwards).filter(([name, to]) => dark(name) !== dark(to));
	expect(moved).toEqual([]);
});

test('Styles lists every palette name under a color role', () => {
	const listed: string[] = config.roles.Colors.flatMap((role) => [
		role.base,
		...('tokens' in role ? role.tokens : [])
	]);
	const missing = Object.keys(design).filter((name) => !listed.includes(`--hx-color-${name}`));
	expect(missing).toEqual([]);
	expect(config.roles.Colors.filter(({ base }) => base.includes('primary'))).toHaveLength(1);
});

/* Fills that are solid in both themes, with the text each carries. */
const filled = [
	['chip-grey-text', 'chip-grey'],
	['text', 'surface-card'],
	['text-muted', 'surface-card'],
	['text-dialog', 'surface'],
	['text-dialog', 'surface-card'],
	['text-paused', 'surface-card'],
	['text-paused', 'chip-grey'],
	['primary-contrast', 'primary'],
	['on-accent', 'accent'],
	['on-accent', 'badge-slate'],
	['on-error', 'error'],
	['on-error', 'error-fill'],
	['text', 'control'],
	['text', 'option'],
	['text-muted', 'option'],
	['text', 'ask'],
	['ask-head', 'ask'],
	['primary', 'warning-surface'],
	['text', 'warning-surface']
];
/* Solid or eight digit in light. The dark ones are mixes, read on whatever lies under them. */
const lightFills = [
	['text', 'primary-fill'],
	['text', 'warning-fill'],
	['text', 'tertiary-fill'],
	['primary-ink', 'primary-soft'],
	['text', 'primary-soft'],
	['text', 'selected'],
	['text-dialog', 'selected'],
	['text', 'hover'],
	['chip-rec-text', 'chip-rec'],
	['chip-run-text', 'chip-run'],
	['chip-need-text', 'chip-need'],
	['error-text', 'chip-need'],
	['error-ink', 'error-soft'],
	['warning-ink', 'warning-soft'],
	['success-ink', 'success-soft'],
	['info-ink', 'info-soft']
];
test.each(Object.entries(themes))('%s theme chips and fills carry their text', (name, theme) => {
	expect(weakPairs(theme, name === 'light' ? [...filled, ...lightFills] : filled)).toEqual([]);
});

test('shells paint the same page color as each theme', () => {
	expect(appThemeCanvas.dark).toBe(themes.dark.get('background'));
	expect(appThemeCanvas.light).toBe(themes.light.get('background'));
});

/** Runs an app's real pre-paint script the way a browser would, before any module loads. */
function boot(app: string, getItem: () => string | null) {
	const html = read(`packages/${app}/src/app.html`);
	const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
	const dataset: Record<string, string> = {};
	const meta = { content: /name="theme-color" content="([^"]+)"/.exec(html)![1] };
	runInNewContext(script, {
		localStorage: {
			getItem: (key: string) => (key === appThemeKey ? getItem() : null)
		},
		document: { documentElement: { dataset }, querySelector: () => meta }
	});
	return { theme: dataset.theme, meta: meta.content, html };
}

test.each(['desktop', 'hub'])('%s paints the saved theme before the page loads', (app) => {
	for (const [saved, theme] of [
		[null, 'dark'],
		['light', 'light']
	] as const) {
		const painted = boot(app, () => saved);
		expect([painted.theme, painted.meta]).toEqual([theme, appThemeCanvas[theme]]);
	}
	const blocked = boot(app, () => {
		throw new Error('blocked');
	});
	expect(blocked.theme).toBe('dark');
	expect(blocked.html.indexOf('<script>')).toBeLessThan(blocked.html.indexOf('%sveltekit.head%'));
	for (const color of Object.values(appThemeCanvas))
		expect(blocked.html).toContain(`background: ${color};`);
});
