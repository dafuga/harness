// @harness-uid u_kw7hf3onif
import { readAppSettings } from './buildAppSettings';
import { withColourTokens } from './buildColourTokens';
import type { BuildRows } from './buildPartRows.types';
import { themedAttributes } from './designSizes';
import type { DesignColours } from './designSizes.types';
import { inspectPlanBoard } from './designPlanArtboard';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';
import { partTesterProject } from './part-tester/partTesterProject';
import { openPartRenderer } from './part-tester/renderPart';

/**
 * The app's theme as the tester renders a built part in it: every token the project's global
 * style sheets declare that is a colour, with its value on white. The sheets are rendered with
 * the project's own html attributes (the light theme) and read by script; no app config runs.
 * Nothing for a project that loads no global style sheet: a package without a root layout.
 * `dark` reads the dark theme instead, so a design drawn in a token's dark value is named.
 * Without a target the package `harness.build.json` names under `app` is read; none, no theme.
 */
export async function readThemeTokens(
	root: string,
	target?: string,
	dark = false
): Promise<Record<string, string> | undefined> {
	const fallback = readAppSettings(root).package;
	const named = target ?? fallback?.replace(/\/?$/, '/');
	if (!named) return undefined;
	const project = partTesterProject(named, root);
	if (!project.styles.length) return undefined;
	const renderer = await openPartRenderer(root, project);
	try {
		const styles = await renderer.styles();
		const attributes = themedAttributes(project.html, dark ? 'dark' : 'light');
		const html = `<!doctype html><html ${attributes}><head><meta charset="utf-8"><style>${styles}</style></head><body></body></html>`;
		const script = await partSightScript();
		return await inspectPlanBoard(root, html, async (page) => {
			await page.evaluate(script);
			return page.evaluate(
				(global) =>
					(globalThis as unknown as Record<string, { themeTokens(): Record<string, string> }>)[
						global
					].themeTokens(),
				partSightGlobal
			);
		});
	} finally {
		await renderer.close();
	}
}

/**
 * The rows with the theme token of each colour their parts draw. The theme is read only when
 * some part has a colour to name, and rows of a project without a known theme stay as they are.
 */
export async function withThemeColours<Rows extends BuildRows>(
	rows: Rows,
	root: string,
	target?: string,
	{ design, theme = 'light' }: DesignColours = {}
): Promise<Rows> {
	const styled = rows.parts.some((part) =>
		[part.style, part.paints?.length, part.rows.some((row) => row.look?.style)].some(Boolean)
	);
	const drawn = rows.parts.some((part) =>
		part.icons?.some((icon) => Boolean(icon.colour ?? icon.tile))
	);
	const dark = theme === 'dark';
	const tokens = styled || drawn ? await readThemeTokens(root, target, dark) : undefined;
	if (!tokens) return rows;
	// A design drawn in a token's value in the other theme is named by it too.
	const other = design ? await readThemeTokens(root, target, !dark) : undefined;
	return withColourTokens(rows, tokens, design, other);
}
