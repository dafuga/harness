import { artboardPresets } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { ComponentContract, SheetState } from './componentSheet.types';
import type { SheetFigure } from './componentSheetHtml';
import { buildArtboardHtml } from './componentSheetRender';

export const SIZE_LABELS = [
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

export function draftFor(options: {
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

export async function renderStateDrafts(options: {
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

export function assembleFigures(options: {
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
