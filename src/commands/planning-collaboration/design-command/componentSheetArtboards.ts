import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { artboardPresets } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { CanvasBoard } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { renderCanvas } from '../../../services/planning-collaboration/design-canvas-service/renderCanvas';
import type { ComponentContract, SheetState } from './componentSheet.types';
import type { SheetFigure } from './componentSheetHtml';
import { appTokenCss, renderComponentToHtml, unresolvedTokenNames } from './componentSheetRender';
import { deriveComponentStates } from './componentSheetStates';
import {
	assembleFigures,
	draftFor,
	renderStateDrafts,
	SIZE_LABELS,
	type SheetDraft
} from './componentSheetDrafts';

export type { SheetDraft };

async function renderDrafts(options: {
	root: string;
	outDir: string;
	contract: ComponentContract;
	absPath: string;
	tokens: string;
	errors: string[];
}): Promise<{
	baseDrafts: SheetDraft[];
	stateDrafts: { state: SheetState; draft: SheetDraft | null }[];
}> {
	const { root, outDir, contract, absPath, tokens, errors } = options;
	const cacheBase = join(outDir, '.cache');
	const states = deriveComponentStates(contract);
	const renderExample = async (props: Record<string, unknown>) =>
		renderComponentToHtml(root, absPath, props, cacheBase);
	let base: { head: string; body: string } | null = null;
	try {
		base = await renderExample(contract.example as Record<string, unknown>);
	} catch (error) {
		errors.push(`example render failed: ${error instanceof Error ? error.message : String(error)}`);
	}
	const baseDrafts: SheetDraft[] = [];
	if (base) {
		for (const [preset, label] of SIZE_LABELS) {
			const size = artboardPresets[preset];
			baseDrafts.push(
				draftFor({
					label: `${contract.name} — ${label} (example)`,
					file: `${preset}.html`,
					width: size.width,
					height: size.height,
					head: base.head,
					body: base.body,
					tokens
				})
			);
		}
	}
	const stateDrafts = await renderStateDrafts({
		contract,
		states,
		base,
		renderExample,
		tokens,
		errors
	});
	return { baseDrafts, stateDrafts };
}

async function renderPngs(
	root: string,
	artboardDir: string,
	drafts: SheetDraft[],
	errors: string[]
): Promise<void> {
	const boards: CanvasBoard[] = drafts.map((draft) => ({
		file: draft.file,
		title: draft.label,
		width: draft.width,
		height: draft.height,
		x: 0,
		y: 0,
		html: draft.html,
		problem: null
	}));
	try {
		const written = await renderCanvas({ root, out: artboardDir, boards, themes: ['light'] });
		for (const draft of drafts) {
			const expectedName = `${draft.file.slice(0, -5)}.light.png`;
			const hit = written.find((path) => basename(path) === expectedName);
			if (hit) draft.figure.png = basename(hit);
		}
	} catch (error) {
		errors.push(`design render failed: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/** Render artboard HTMLs and optional PNGs for the component example and derived states. */
export async function renderSheetArtboards(options: {
	root: string;
	outDir: string;
	contract: ComponentContract;
	absPath: string;
	skipPngRender?: boolean;
	errors: string[];
}): Promise<{
	baseFigures: SheetFigure[];
	stateFigures: { state: SheetState; figure: SheetFigure }[];
	unresolvedTokens: string[];
}> {
	const { root, outDir, contract, absPath, skipPngRender, errors } = options;
	const artboardDir = join(outDir, 'artboards');
	mkdirSync(artboardDir, { recursive: true });
	const tokens = appTokenCss(root);
	let baseDrafts: SheetDraft[] = [];
	let stateDrafts: { state: SheetState; draft: SheetDraft | null }[] = [];
	if (contract.example) {
		({ baseDrafts, stateDrafts } = await renderDrafts({
			root,
			outDir,
			contract,
			absPath,
			tokens,
			errors
		}));
	}
	const drafts = [...baseDrafts, ...stateDrafts.map((entry) => entry.draft)].filter(
		(draft): draft is SheetDraft => draft !== null
	);
	for (const draft of drafts) writeFileSync(join(artboardDir, draft.file), draft.html);
	if (!skipPngRender && drafts.length) await renderPngs(root, artboardDir, drafts, errors);
	const { baseFigures, stateFigures } = assembleFigures({
		contract,
		baseDrafts,
		stateDrafts,
		errors
	});
	const unresolvedTokens = unresolvedTokenNames(
		drafts.map((draft) => draft.html),
		tokens
	);
	return { baseFigures, stateFigures, unresolvedTokens };
}
