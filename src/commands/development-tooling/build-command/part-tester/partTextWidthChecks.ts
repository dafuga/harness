// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { PartJudgeInput, RowFailure, Viewport } from './partTester.types';
import type { ClippedText, PageSight } from './partVisibility.types';

const maxClipped = 4;

const rowTextLabel = (row: ContractRow) =>
	row.kind === 'text' ? `text "${row.value}"` : `${row.role} "${row.value}"`;

/** Enrich a missing-row message with the DOM text that was actually rendered. */
export function missingRowSeen(seen: string, texts: string[]): string {
	if (seen !== 'not in the page' || !texts.length) return seen;
	const shown = texts.slice(0, 4).join(' | ').slice(0, 120);
	return `${seen} (DOM text: "${shown}")`;
}

/** Failure emitted when a non-page part with rows exports no `example` props. */
export const noExampleFailure = (target: string, desktop: Viewport): RowFailure => ({
	row: target,
	check: 'example',
	viewport: `${desktop.width}x${desktop.height}`,
	expected: `example props exported from ${target} (<script module> export const example)`,
	seen: 'no `example` export'
});

/** Pure: missing row failures enriched with rendered DOM text. */
export const missingRows = (
	rows: ContractRow[],
	sight: PageSight,
	viewport: string
): RowFailure[] =>
	rows.flatMap((row, index) =>
		sight.rows[index].ok
			? []
			: [
					{
						row: row.id,
						check: 'example' as const,
						viewport,
						expected: `${rowTextLabel(row)} ${row.kind === 'text' ? 'visible to a person' : 'reachable by role and name'}`,
						seen: missingRowSeen(sight.rows[index].seen, sight.texts)
					}
				]
	);

function clippedFailure(part: string, entry: ClippedText, viewport: string): RowFailure {
	const over = Math.max(0, entry.fullWidth - entry.shownWidth);
	return {
		row: part,
		check: 'example',
		viewport,
		expected: `text "${entry.text}" rendered without horizontal truncation within ${entry.shownWidth}px`,
		seen: `text truncated/overflows at ${entry.fullWidth}px (${over}px past ${entry.shownWidth}px)`
	};
}

const isComponentWidthSubject = ({
	kind,
	layout,
	rows
}: Pick<PartJudgeInput, 'kind' | 'layout' | 'rows'>) =>
	kind === 'component' && !layout && !rows.own && Boolean(rows.box);

function widthMismatch(
	designWidth: number,
	renderedWidth: number,
	extent: number,
	hasText: boolean
): string | undefined {
	if (extent > designWidth + Math.max(4, designWidth * 0.1))
		return `${extent}px (overflows design box by ${extent - designWidth}px)`;
	if (hasText && Math.abs(renderedWidth - designWidth) > Math.max(4, designWidth * 0.15))
		return `${renderedWidth}px`;
	return undefined;
}

function widthFailure(
	input: Pick<PartJudgeInput, 'kind' | 'layout' | 'rows'>,
	sight: PageSight,
	viewport: string
): RowFailure[] {
	if (!isComponentWidthSubject(input)) return [];
	const { rows } = input;
	const designWidth = rows.box!.width;
	const builtWidth = sight.built ? Math.round(sight.built[2] - sight.built[0]) : 0;
	const extent = sight.contentWidth ?? 0;
	const renderedWidth = Math.max(builtWidth, extent);
	if (renderedWidth <= 0) return [];
	const hasText = rows.rows.some((row) => row.kind === 'text');
	const seen = widthMismatch(designWidth, renderedWidth, extent, hasText);
	if (!seen) return [];
	return [
		{
			row: rows.style?.id ?? rows.part,
			check: 'style',
			viewport,
			expected: `width ~${designWidth}px, as the design draws ${rows.part}`,
			seen
		}
	];
}

/**
 * Pure: fail horizontally truncated/overflowing text and component width mismatches
 * (including unbordered text components like PageTitleHeading whose CSS width overflows `#part`).
 */
export function textWidthFailures(
	input: Pick<PartJudgeInput, 'kind' | 'layout' | 'rows'>,
	sight: PageSight,
	viewport: string
): RowFailure[] {
	if (input.rows.own) return [];
	const clipped = (sight.clippedTexts ?? [])
		.slice(0, maxClipped)
		.map((entry) => clippedFailure(input.rows.part, entry, viewport));
	return [...clipped, ...widthFailure(input, sight, viewport)];
}
