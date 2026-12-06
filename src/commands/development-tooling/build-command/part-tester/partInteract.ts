// @harness-uid u_kw7hf3onif
import { themedAttributes } from '../designSizes';
import { containerStyle } from './partContainer';
import { interactChecks, interactFailures, interactNote } from './partInteractChecks';
import type {
	PartJudgeInput,
	PartProps,
	PartReport,
	PartTools,
	Viewport
} from './partTester.types';

/** The roles of a row a person clicks, taps or tabs to. */
const handled = /^(button|link|checkbox|switch|radio|tab)$/;

/** Pure: whether the part's rows name a control a person can click. */
export const hasClickable = (input: PartJudgeInput) =>
	input.rows.rows.some((row) => row.kind === 'control' && handled.test(row.role ?? ''));

/** The page the part is mounted in: the project's styles and the part's own, and an empty part. */
async function interactPage(
	input: PartJudgeInput,
	{ renderer }: PartTools,
	{ head, view }: { head: string; view: Viewport }
) {
	const attributes = themedAttributes(renderer.project.html, input.theme);
	const width = containerStyle(input, view, true);
	const styles = `<style>${await renderer.styles()}</style>${head}`;
	return `<!doctype html><html ${attributes}><head><meta charset="utf-8">${styles}</head><body><div id="part" style="${width}"></div></body></html>`;
}

/**
 * Hover, focus and click every control the rows name, in the browser with the part mounted as the
 * app mounts it, and fail one that moves when hovered, shows no focus, does not change its state
 * when clicked, or changes though it is disabled. A part that cannot be mounted, or a browser
 * that cannot try it, is a note: the static looks already judged what it draws.
 */
export async function judgeInteraction(
	input: PartJudgeInput,
	report: PartReport,
	{ tools, props, view }: { tools: PartTools; props: PartProps; view: Viewport }
) {
	const { renderer, page } = tools;
	if (!hasClickable(input) || !renderer.client || !page.interact) return;
	const part = await renderer.part(input.target);
	const unmet = (why: string) => report.notes.push(`Interaction not tried: ${why}`);
	const client = await renderer.client(input.target).catch((error: unknown) => {
		unmet(`the part could not be bundled for the browser (${String(error).split('\n')[0]})`);
	});
	if (!client) return;
	const html = await interactPage(input, tools, { head: part.html(props).head, view });
	const sight = await page.interact({ html, client, props, viewport: view, rows: input.rows.rows });
	const size = `${view.width}x${view.height}`;
	report.failures.push(...interactFailures(input.rows.rows, sight.trials, size));
	if (sight.skipped) unmet(sight.skipped);
	if (!sight.trials.length) return;
	report.notes.push(interactNote(sight.trials));
	report.interacted = interactChecks(sight.trials);
}
