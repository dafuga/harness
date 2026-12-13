import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { artboardPresets } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { CanvasBoard } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { renderCanvas } from '../../../services/planning-collaboration/design-canvas-service/renderCanvas';
import type { ComponentContract, SheetState } from './componentSheet.types';
import type { SheetFigure } from './componentSheetHtml';
import {
	appTokenCss,
	buildArtboardHtml,
	renderComponentToHtml,
	unresolvedTokenNames
} from './componentSheetRender';
import { deriveComponentStates } from './componentSheetStates';

const SIZE_LABELS = [
	['desktop', 'Desktop'],
	['tablet', 'Tablet'],
	['mobile', 'Phone']
] as const;

export type SheetDraft = {
	label: string;
	width: number;
	height: number;
	file: string;
	html: string;
	figure: SheetFigure;
};

function draftFor(options: {
	label: string;
	file: string;
	width: number;
	height: number;
	head: string;
	body: string;
	tokens: string;
}): SheetDraft {
	const { label, file, width, height, head, body, tokens } = options;
	return {
		label,
		width,
		height,
		file,
		html: buildArtboardHtml({ title: label, width, height, head, body, tokens }),
		figure: { label, width, height, body, png: null, error: null }
	};
}

async function renderStateDrafts(options: {
	contract: ComponentContract;
	states: SheetState[];
	base: { head: string; body: string } | null;
	renderExample: (props: Record<string, unknown>) => Promise<{ head: string; body: string }>;
	tokens: string;
	errors: string[];
}): Promise<{ state: SheetState; draft: SheetDraft | null }[]> {
	const { contract, states, base, renderExample, tokens, errors } = options;
	const stateDrafts: { state: SheetState; draft: SheetDraft | null }[] = [];
	for (const state of states) {
		if (!base) {
			stateDrafts.push({ state, draft: null });
			continue;
		}
		try {
			const rendered = await renderExample({ ...(contract.example as object), ...state.patch });
			const size = artboardPresets.mobile;
			stateDrafts.push({
				state,
				draft: draftFor({
					label: `${contract.name} — ${state.label}`,
					file: `state-${state.id}.html`,
					width: size.width,
					height: size.height,
					head: rendered.head,
					body: rendered.body,
					tokens
				})
			});
		} catch (error) {
			errors.push(
				`state ${state.id} render failed: ${error instanceof Error ? error.message : String(error)}`
			);
			stateDrafts.push({ state, draft: null });
		}
	}
	return stateDrafts;
}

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

function assembleFigures(options: {
	contract: ComponentContract;
	baseDrafts: SheetDraft[];
	stateDrafts: { state: SheetState; draft: SheetDraft | null }[];
	errors: string[];
}): { baseFigures: SheetFigure[]; stateFigures: { state: SheetState; figure: SheetFigure }[] } {
	const { contract, baseDrafts, stateDrafts, errors } = options;
	const failedFigure = (label: string, width: number, height: number): SheetFigure => ({
		label,
		width,
		height,
		body: null,
		png: null,
		error: errors[0] ?? 'render failed'
	});
	const baseFigures: SheetFigure[] = contract.example
		? SIZE_LABELS.map(([preset, label]) => {
				const draft = baseDrafts.find((entry) => entry.file === `${preset}.html`);
				const size = artboardPresets[preset];
				return draft
					? draft.figure
					: failedFigure(`${contract.name} — ${label} (example)`, size.width, size.height);
			})
		: [];
	const stateFigures = stateDrafts.map(({ state, draft }) => ({
		state,
		figure: draft
			? draft.figure
			: failedFigure(
					`${contract.name} — ${state.label}`,
					artboardPresets.mobile.width,
					artboardPresets.mobile.height
				)
	}));
	return { baseFigures, stateFigures };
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
