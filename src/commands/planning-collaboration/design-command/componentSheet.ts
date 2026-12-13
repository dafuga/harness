import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { renderSheetArtboards } from './componentSheetArtboards';
import { readComponentContract } from './componentSheetContract';
import { buildComponentSheetHtml } from './componentSheetHtml';
import { factoryOwnershipFor } from './componentSheetOwnership';
import { resolveComponentPath } from './componentSheetResolve';
import type { ComponentSheetResult, SheetPreview } from './componentSheet.types';

export { resolveComponentPath };

/**
 * Build one component sheet under outDir: contract sections plus desktop,
 * tablet and phone previews of the module example and its contract states.
 */
export async function buildComponentSheet(options: {
	root: string;
	name: string;
	from?: string;
	outDir?: string;
	skipPngRender?: boolean;
}): Promise<ComponentSheetResult> {
	const { root, skipPngRender } = options;
	const resolved = resolveComponentPath(root, options.name, options.from);
	const name = basename(resolved.absPath, '.svelte');
	const outDir = resolve(root, options.outDir ?? join('output/component-sheets', name));
	const source = readFileSync(resolved.absPath, 'utf8');
	const contract = readComponentContract(source, resolved.relPath, name);
	const ownership = factoryOwnershipFor(root, resolved.relPath);
	const errors: string[] = [];
	const { baseFigures, stateFigures, unresolvedTokens } = await renderSheetArtboards({
		root,
		outDir,
		contract,
		absPath: resolved.absPath,
		skipPngRender,
		errors
	});
	const html = buildComponentSheetHtml({
		contract,
		ownership,
		errors,
		unresolvedTokens,
		baseFigures,
		stateFigures
	});
	const sheetHtml = join(outDir, 'sheet.html');
	writeFileSync(sheetHtml, html);
	const previews: SheetPreview[] = [
		...baseFigures,
		...stateFigures.map((entry) => entry.figure)
	].map((figure) => ({
		label: figure.label,
		width: figure.width,
		height: figure.height,
		artboard: figure.png ? `artboards/${figure.png}` : '',
		png: figure.png
	}));
	return { name, path: resolved.relPath, outDir, sheetHtml, previews, ownership, errors };
}
