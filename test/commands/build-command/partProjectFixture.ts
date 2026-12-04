import { cpSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fixRealRows, realPlanFolder } from './partTesterFixture';

/** The plan part the themed badge is judged as, and where a package keeps the fixture part. */
export const themedPart = 'New badge';
const themedFile = 'src/components/shared-primitives/ThemedBadge.svelte';
export const themedTarget = (project: string) => `packages/${project}/${themedFile}`;

/** The theme token of each colour the badge draws, as a build names them for its worker. */
export const badgeTokens = {
	fill: '--hx-color-primary-fill',
	line: '--hx-color-border',
	ink: '--hx-color-text'
};

/**
 * A badge built as the build tells a worker to build: every colour is a token of the app's
 * theme and none is a literal, so it is drawn right only where the app's style sheets load.
 */
const themedBadge = `<script module lang="ts">
	export const example = { label: 'New' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<span class="themed-badge">{label}</span>

<style>
	.themed-badge {
		display: inline-flex;
		box-sizing: border-box;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 20px;
		padding: 2px 8px;
		border: 1px solid var(${badgeTokens.line});
		border-radius: 999px;
		background: var(${badgeTokens.fill});
		color: var(${badgeTokens.ink});
		font-size: 12px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}
</style>
`;

/** Write the themed badge into a package of the workspace. */
export function writeThemedBadge(root: string, project: string) {
	const file = join(root, themedTarget(project));
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, themedBadge);
}

/**
 * The Desktop package as a part task sees it, in place of the workspace's link to the real one:
 * its own Svelte config, and links to its real root layout and style sheets. Its components are
 * the workspace's own, so a fixture part can be written there.
 */
export function desktopPackage(root: string) {
	const real = join(process.cwd(), 'packages/desktop');
	const desktop = join(root, 'packages/desktop');
	unlinkSync(desktop);
	mkdirSync(join(desktop, 'src'), { recursive: true });
	cpSync(join(real, 'svelte.config.js'), join(desktop, 'svelte.config.js'));
	for (const path of ['src/lib', 'src/routes'])
		symlinkSync(join(real, path), join(desktop, path), 'dir');
}

/**
 * Fix the real rows with the style an approved artboard draws the badge in: a filled pill with a
 * thin line and bold text, each colour at the value the app's theme holds for its token.
 */
export function fixThemedRows(root: string, theme: Record<string, string>) {
	fixRealRows(root);
	const path = join(root, realPlanFolder, 'part-rows.json');
	const fixed = JSON.parse(readFileSync(path, 'utf8')) as {
		parts: { part: string; style?: object; rows: { id: string }[] }[];
	};
	const badge = fixed.parts.find((part) => part.part === themedPart)!;
	badge.style = {
		id: badge.rows[0].id,
		...{ width: 44, height: 20, background: theme[badgeTokens.fill] },
		border: { width: 1, line: 'solid', colour: theme[badgeTokens.line] },
		...{ radius: 'pill', padding: [2, 8, 2, 8] },
		...{ colour: theme[badgeTokens.ink], fontSize: 12, fontWeight: 700 }
	};
	writeFileSync(path, JSON.stringify(fixed));
}
