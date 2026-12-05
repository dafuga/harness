// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { uiDesignGuide } from '../../../guides/development-tooling/uiDesign';
import type {
	ArtboardSize,
	CanvasBoard
} from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { listDesigns } from '../../planning-collaboration/design-command/listDesigns';
import { chipConsistencyProblems } from './designChipChecks';
import {
	crossSizeContentProblems,
	noteProblems,
	phoneListProblems,
	sidebarProblems
} from './designCrossSizeCheck';
import { climb, startsWithHaiku } from './designReferenceDrawing';
import { shrunkPictures, withArtboardPage } from './designReferenceRender';
import { findCards, findDesignerNotes, findSidebar } from './designSelfCheckDefects';
import { findHeaderMeta, findStatusChips, findTopIconBadges } from './designSelfCheckHeader';
import type { BoardSnapshot } from './designSelfCheckDefects.types';
import type { CheckRound, DesignProblem, Rendered, SelfCheckAsk } from './designSelfCheck.types';

const themes = ['light', 'dark'] as const;

const reviewAnswer = z.object({
	findings: z
		.array(
			z.object({
				artboard: z.enum(['Desktop', 'Tablet', 'Phone']),
				theme: z.enum(['light', 'dark', 'both']),
				problem: z.string().trim().min(1).max(600)
			})
		)
		.max(20)
});

/** What `harness design list` reports against the canvas: a passing design has none. */
function listProblems({ service, canvas }: SelfCheckAsk): DesignProblem[] {
	const rows = JSON.parse(listDesigns(service, canvas, true)) as {
		file: string;
		problems: string[];
	}[];
	return rows.flatMap((row) =>
		row.problems.map((problem) => ({ artboard: row.file.replace(/\.html$/, ''), problem }))
	);
}

/** One PNG per artboard and theme, plus structural snapshots on light, using one browser. */
async function inspectArtboard(
	page: Parameters<Parameters<typeof withArtboardPage>[2]>[0],
	artboard: string,
	size: ArtboardSize
): Promise<BoardSnapshot> {
	const [notes, sidebar, cards, header, statusChips, topIconBadges] = await Promise.all([
		findDesignerNotes(page),
		findSidebar(page),
		findCards(page),
		findHeaderMeta(page),
		findStatusChips(page),
		findTopIconBadges(page)
	]);
	return {
		artboard,
		width: size.width,
		height: size.height,
		notes,
		sidebar,
		cards,
		...header,
		statusChips,
		topIconBadges
	};
}

async function renderThemes({ browser }: SelfCheckAsk, boards: CanvasBoard[], out: string) {
	await mkdir(out, { recursive: true });
	const made: Rendered[] = [];
	const snapshots: BoardSnapshot[] = [];
	for (const board of boards)
		for (const theme of themes) {
			const name = board.file.replace(/\.html$/, '');
			const size = { width: board.width, height: board.height };
			const path = join(out, name + '.' + theme + '.png');
			const bytes = await withArtboardPage(
				browser,
				{ html: board.html, size, theme },
				async (p) => {
					if (theme === 'light') snapshots.push(await inspectArtboard(p, name, size));
					return p.screenshot();
				}
			);
			await writeFile(path, bytes);
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			made.push({ ...size, artboard: name, theme, path, bytes, sha256 });
		}
	return { made, snapshots };
}

function structuralProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const all = [
		...noteProblems(snapshots),
		...sidebarProblems(snapshots),
		...phoneListProblems(snapshots),
		...chipConsistencyProblems(snapshots),
		...crossSizeContentProblems(snapshots)
	];
	const seen = new Set<string>();
	return all.filter((p) => {
		const key = p.artboard + '\0' + p.problem;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** An artboard whose two themes are the same picture supports only one of them. */
const oneTheme = (made: Rendered[]): DesignProblem[] =>
	made
		.filter((shot) => shot.theme === 'light')
		.filter((light) =>
			made.some((dark) => dark !== light && dark.artboard === light.artboard && same(dark, light))
		)
		.map(({ artboard }) => ({
			artboard,
			theme: 'dark',
			problem:
				'the dark theme renders exactly like the light one: override the colour tokens under :root[data-theme="dark"].'
		}));

const same = (one: Rendered, other: Rendered) => one.sha256 === other.sha256;

function reviewPrompt(target: string, made: Rendered[]) {
	const order = made.map((s, i) => i + 1 + '. ' + s.artboard + ' ' + s.theme).join('; ');
	return [
		'Check the rendered artboards of ' + target + ' against the UI design rules below.',
		'The attached pictures are, in this order: ' + order + '.',
		'Compare all three sizes (Desktop, Tablet, Phone) for the same content and structure. Report: (1) any designer or explanatory note drawn inside the page frame; (2) any desktop or tablet sidebar shorter than the artboard height; (3) any phone list hiding items without a visible "Show N more" control; (4) inconsistent status/attention chips across sizes (tablet chips must sit in the top header bar like desktop; phone uses compact icon badges with counts in the top header bar); (5) cross-size content mismatches across Desktop, Tablet and Phone; (6) cut-off or overlapping text, unreadable contrast in either theme, horizontal overflow, empty icon boxes. Grouped category cards belonging to one list screen and compact top-bar icon badges on phone are valid. An empty findings list passes.',
		uiDesignGuide.summary,
		'Rules:\n- ' + uiDesignGuide.rules.join('\n- '),
		'Anti-patterns:\n- ' + uiDesignGuide.antiPatterns.join('\n- ')
	].join('\n\n');
}

/** A model looks at every render beside `harness info ui-design`. */
async function visionProblems(ask: SelfCheckAsk, made: Rendered[]): Promise<DesignProblem[]> {
	const { session, browser, target, round } = ask;
	const pictures = made.map((shot) => ({ ...shot, x: 0, y: 0 }));
	const prefix = 'check-' + round;
	const images = await shrunkPictures(browser, pictures, { run: session.run, prefix });
	const prompt = reviewPrompt(target, made);
	const escalated =
		round > 0 && session.model !== undefined && startsWithHaiku(session.model)
			? 'antigravity-claude-sonnet-5-5'
			: undefined;
	const step = {
		stage: 'review' as const,
		...(escalated ? { model: escalated } : {}),
		prompt,
		images,
		schema: reviewAnswer
	};
	return (await climb(session, step, () => {})).findings;
}

/**
 * The check a drawing passes before anyone is asked: no `harness design list` problem, both themes
 * drawn, and nothing a vision review of the renders finds. The paid review runs only on a canvas
 * the free checks pass.
 */
export async function selfCheck(ask: SelfCheckAsk): Promise<CheckRound> {
	const { service, canvas, session, round } = ask;
	const listed = listProblems(ask);
	if (listed.length) return { round, problems: listed, pictures: [] };
	const { made, snapshots } = await renderThemes(
		ask,
		service.read(canvas).boards,
		join(session.run, 'render-' + round)
	);
	const flat = oneTheme(made);
	const structural = flat.length ? flat : structuralProblems(snapshots);
	const problems = structural.length ? structural : await visionProblems(ask, made);
	return { round, problems, pictures: made.map((shot) => shot.path) };
}
