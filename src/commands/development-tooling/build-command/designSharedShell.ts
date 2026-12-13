// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	brandGrid,
	brandTiles
} from '../../../../packages/reports/src/utils/development-tooling/brandMark';
import { ExpectedCliError } from '../../../core/errors';

const reports = 'packages/reports/src';
const kit = 'components/explorer-ui/explorer-kit';
const primitives = 'components/shared-primitives';

function source(root: string, path: string) {
	const target = resolve(realpathSync(root), reports, path);
	if (realpathSync(target) !== target)
		throw new ExpectedCliError('Design inputs cannot use symbolic links.');
	return readFileSync(target, 'utf8');
}

function mark() {
	const tiles = brandTiles
		.map(({ x, y, size }) => `<rect x="${x}" y="${y}" width="${size}" height="${size}"/>`)
		.join('');
	return `<svg data-brand-mark="modular-h" aria-hidden="true" fill="currentColor" width="22" height="22" viewBox="0 0 ${brandGrid} ${brandGrid}">${tiles}</svg>`;
}

/** Read the project's reviewed design tokens and components. Hub pages are drawn content-only; HubPagesShell frames them via contextFrame. */
export function loadSharedShell(root: string, _input: Record<string, unknown>) {
	if (!existsSync(join(root, reports, 'lib/styles/app-tokens.css'))) return undefined;
	const tokens = ['app-tokens', 'app-theme-light']
		.map((name) => source(root, 'lib/styles/' + name + '.css'))
		.join('\n');
	const components = ['Card', 'Pill', 'Notice', 'EmptyState', 'Modal', 'Select'].map(
		(name, index) => {
			const file = (index < 4 ? kit : primitives) + '/' + name + '.svelte';
			const component = source(root, file);
			const variants = component.match(/variant\?: ([^;]+);/)?.[1]?.match(/'[a-z-]+'/g);
			return variants ? name + ' (' + variants.join(', ') + ')' : name;
		}
	);
	const palette = tokens.match(/--hx-color-[\w-]+:\s*#[a-f\d]+;/gi)?.join(' ');
	return { tokens, layout: undefined, components, palette };
}

export function designInstructions(shell: NonNullable<ReturnType<typeof loadSharedShell>>) {
	return `Use the shared project design system. Use {{HARNESS_MARK}} for the Harness logo, never a letter. Components: ${shell.components.join(', ')}. Use CSS variables from the shared tokens, supplied by the command (dark then light): ${shell.palette}. Draw only page content inside one main (no app header, navigation, sidebar or account controls; HubPagesShell frames pages via contextFrame). Return a full HTML document, including title, charset and viewport. Put page styles in head and scope them to main and its descendants. No scripts or external resources.`;
}

export function frameDesign(shell: NonNullable<ReturnType<typeof loadSharedShell>>, html: string) {
	const { tokens } = shell;
	const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
	const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
	if (!head || !body || !/^\s*<!doctype html>/i.test(html))
		throw new ExpectedCliError('Expected a complete design document.');
	return html
		.replaceAll('{{HARNESS_MARK}}', mark())
		.replace(/<\/head>/i, () => '<style>' + tokens + '</style></head>');
}
