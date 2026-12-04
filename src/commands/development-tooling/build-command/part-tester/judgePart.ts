// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { ContractRow, DesignBox, PartRows } from '../buildPartRows.types';
import { besideFailures, rightEndFailures } from './partBeside';
import { lookFailures } from './partLookChecks';
import { orderFailures } from './partOrder';
import { noTextFailures } from './partOwnText';
import { containerStyle } from './partContainer';
import { copyFailures, layoutMarks } from './partLayoutUse';
import { judgePhone } from './partPhone';
import { judgePicture, proofShot, readDesignProof } from './partPicture';
import { shellFailures, shellHtml, shellOf } from './partShell';
import { slotLook } from './partSlots';
import { styleFailures } from './partStyleChecks';
import { surfaceFailures } from './partSurface';
import { unreadFailures } from './partUnread';
import type {
	LookAt,
	PartJudgeInput,
	PartDraw,
	PartProps,
	PartReport,
	PartTools,
	RowFailure,
	Viewport
} from './partTester.types';
import type { Edges, PageSight } from './partVisibility.types';
import { propLeaves, swapProps } from './swapProps';

/** The size a part is rendered at when the build fixed none: plans older than the design size. */
const wide: Viewport = { width: 1440, height: 900 };
const desk = (input: PartJudgeInput) => input.rows.view ?? input.viewport ?? wide;
const size = (view: Viewport) => `${view.width}x${view.height}`;
const label = (row: ContractRow) =>
	row.kind === 'text' ? `text "${row.value}"` : `${row.role} "${row.value}"`;
const box = (edges: Edges | null): DesignBox | null =>
	edges && {
		x: Math.round(edges[0]),
		y: Math.round(edges[1]),
		width: Math.round(edges[2] - edges[0]),
		height: Math.round(edges[3] - edges[1])
	};

/**
 * Judge one built part against its fixed rows, as a person sees it in Chromium, in a page of the
 * size the design was measured at. A look the contract stage did not read fails the part. Its
 * picture, taken alone with the room its design crop shows around it, must match that crop: size,
 * colours, border, corners and content. Example render:
 * every row is visible at the desktop size, a part whose crop shows no text shows none, rows the
 * design has side by side or at the right end stay so, struck text, dashed borders, fills and
 * boxes match what the contract stage read from the approved artboard, each element's style
 * (background, border, corners, padding, text and painted size) is the design's own, and sections and the page
 * keep the design's order from top to bottom there. At phone size they never scroll sideways,
 * and the page is judged against the approved phone artboard when the contract stage read it.
 * Swap render: every example value that was shown is replaced by a marker; each marker must show
 * and no row may remain, so content is props all the way down. Slot render: a part that leaves a
 * place open shows what it is passed there. A layout part with a content slot is rendered at the
 * size its rows give with a dashed placeholder child, which it must show at the slot's box.
 */
export async function judgePart(input: PartJudgeInput, tools: PartTools): Promise<PartReport> {
	const { kind, target, rows: wanted } = input;
	const desktop = desk(input);
	const report: PartReport = {
		...{ part: wanted.part, kind, target, verdict: 'pass', rows: wanted.rows.length },
		...{ failures: unreadFailures(input, size(desktop)), notes: [], screenshots: [] }
	};
	try {
		const part = await tools.renderer.part(target);
		const example = input.props ?? part.example;
		if (!example && kind !== 'page' && wanted.rows.length)
			report.failures.push(noExample(target, desktop));
		else {
			const proof = await readDesignProof(input, report, size(desktop));
			const layouts = await layoutMarks(input.layouts, tools.renderer);
			const html = shellHtml(shellOf(input), part.html, tools.renderer.snippet);
			const draw = { html, proof, desktop, layouts };
			const look = (rows = wanted) => looker({ ...input, rows }, tools, draw, report);
			await judgeRenders(input, report, example, look);
			const slot = { look, snippet: tools.renderer.snippet };
			report.failures.push(...(await slotLook(wanted, example ?? {}, desktop, slot)));
			const held = { viewport: size(desktop), page: tools.page };
			report.failures.push(...(await judgePicture(proof, report, held)));
		}
	} catch (error) {
		const seen = error instanceof Error ? error.message.split('\n')[0] : String(error);
		const failed = { row: target, check: 'render' as const, viewport: size(desktop) };
		report.failures.push({ ...failed, expected: 'the part renders', seen });
	}
	report.verdict = report.failures.length ? 'fail' : 'pass';
	return report;
}

async function judgeRenders(
	input: PartJudgeInput,
	report: PartReport,
	example: PartProps | undefined,
	at: (rows?: PartRows) => LookAt
) {
	const { kind, rows: wanted } = input;
	const desktop = desk(input);
	const look = at();
	const rows = wanted.rows;
	const values = propLeaves(example).map((leaf) => leaf.value);
	const shown = await look(example ?? {}, desktop, 'example', values);
	report.failures.push(...missing(rows, shown, size(desktop)));
	report.failures.push(...noTextFailures(wanted, shown, size(desktop)));
	report.failures.push(...besideFailures(wanted, shown, size(desktop)));
	report.failures.push(...rightEndFailures(wanted, shown, size(desktop), kind === 'component'));
	report.failures.push(...lookFailures(wanted, shown, size(desktop)));
	report.failures.push(...styleFailures(wanted, shown, size(desktop)));
	report.failures.push(...surfaceFailures(wanted, shown, size(desktop)));
	report.failures.push(...copyFailures(shown.copies, size(desktop)));
	report.failures.push(...shellFailures(input, shown, size(desktop), report));
	if (wanted.box) report.advisory = { design: wanted.box, built: box(shown.built) };
	if (kind !== 'component') {
		report.failures.push(...orderFailures(rows, shown.rows, size(desktop)));
		await judgePhone(input, report, { example: example ?? {}, at, desk: shown, wide: desktop });
	}
	const phone = wanted.phone
		? { width: wanted.phone.width, height: wanted.phone.height }
		: undefined;
	const again = { look, desktop, phone };
	if (example) report.failures.push(...(await swapFailures(rows, example, shown, again)));
	else report.notes.push('No example props: the swap render was not run.');
}

/** Content is props: change every shown example value and nothing of the example may stay. */
async function swapFailures(
	rows: ContractRow[],
	example: PartProps,
	shown: PageSight,
	{ look, desktop, phone }: { look: LookAt; desktop: Viewport; phone?: Viewport }
) {
	const leaves = propLeaves(example).filter((_, index) => shown.values[index]);
	const swap = swapProps(example, new Set(leaves.map((leaf) => leaf.path)));
	const markers = swap.markers.map((row) => row.marker);
	const after = await look(swap.props, desktop, 'swap', markers);
	const missingAtDesk = swap.markers.some((_, index) => !after.values[index]);
	const onPhone = missingAtDesk && phone ? await look(swap.props, phone, 'swap', markers) : null;
	const failed = { check: 'swap' as const, viewport: size(desktop) };
	const unseen = swap.markers.flatMap(({ path, value }, index) =>
		after.values[index] || onPhone?.values[index]
			? []
			: [
					{
						...{ row: path, ...failed },
						expected: `the value passed as ${path} is shown (the example "${value}" was)`,
						seen: `the changed value of ${path} is not visible`
					}
				]
	);
	const kept = rows.flatMap((row, index) =>
		after.rows[index].ok
			? [
					{
						...{ row: row.id, ...failed },
						expected: `${label(row)} comes from a prop: gone once every example value changed`,
						seen: 'still there with different props, so it is fixed content'
					}
				]
			: []
	);
	return [...unseen, ...kept];
}

const noExample = (target: string, desktop: Viewport): RowFailure => ({
	...{ row: target, check: 'example', viewport: size(desktop) },
	expected: `example props exported from ${target} (<script module> export const example)`,
	seen: 'no `example` export'
});

const missing = (rows: ContractRow[], sight: PageSight, viewport: string): RowFailure[] =>
	rows.flatMap((row, index) =>
		sight.rows[index].ok
			? []
			: [
					{
						...{ row: row.id, check: 'example' as const, viewport },
						expected: `${label(row)} ${row.kind === 'text' ? 'visible to a person' : 'reachable by role and name'}`,
						seen: sight.rows[index].seen
					}
				]
	);

/** Shared layout parts checked at this viewport: phone-only layouts on phone, desktop layouts on desktop. */
const layoutsAt = (layouts: PartDraw['layouts'], viewport: Viewport, name: string) => {
	if (name !== 'example' || !layouts?.length) return undefined;
	const kept = layouts.filter((layout) =>
		viewport.width <= 480 ? layout.phoneOnly : !layout.phoneOnly
	);
	return kept.length ? kept : undefined;
};

/**
 * One render in the browser: the part's markup inside the project's page, pictured. A part the
 * design crops is as wide as its crop there, except at the phone size; its example render at
 * the design's size is also pictured alone, for the proof against that crop.
 */
function looker(
	input: PartJudgeInput,
	{ renderer, page }: PartTools,
	draw: PartDraw,
	report: PartReport
): LookAt {
	const { kind, rows, out, stem } = input;
	const project = renderer.project;
	return async (props, viewport, name, values) => {
		const { head, body } = draw.html(props);
		const full = size(viewport) === size(draw.desktop);
		const width = containerStyle(input, viewport, full);
		const shot = join(out, `${stem}.${name}-${size(viewport)}.png`);
		const document = `<!doctype html><html ${project.html}><head><meta charset="utf-8"><style>${await renderer.styles()}</style>${head}</head><body><div id="part" style="${width}">${body}</div></body></html>`;
		report.screenshots.push(shot);
		const whole = kind !== 'component';
		const loose = (rows.struck ?? []).map((text) => text.value);
		const first = full && name === 'example';
		const proof = draw.proof && first ? proofShot(draw.proof) : undefined;
		const layouts = layoutsAt(draw.layouts, viewport, name);
		const seen = { html: document, viewport, rows: rows.rows, values, shot, whole, loose };
		const look = { ...seen, proof, ...(layouts ? { layouts } : {}) };
		const sight = await page.look(look);
		if (draw.proof && proof) {
			draw.proof.seen = sight.pictured;
			draw.proof.example = shot;
		}
		return sight;
	};
}
