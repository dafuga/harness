// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { fillArtboardPlaceholders } from './artboardPlaceholders';
import { changedRegions } from './designChangeRegions';
import { showArtboard } from './designPlanArtboard';
import { fitParts } from './planChangeFit';
import { readChangeContext } from './planChangeContext';
import { decideChangeRows } from './planChangeRows';
import type { ChangePlan, ChangeRequest, PlannedPart } from './planChange.types';

const groups = ['page', 'section', 'shared'] as const;
const groupAt = (index: number, sections: number) =>
	groups[Number(index > 0) + Number(index > sections)];
/** Every row of the plan with its final crop: the page, then its sections, then the shared parts. */
function plannedParts({ pictures, listed: [sections, shared] }: ChangeRequest): PlannedPart[] {
	const page = { description: 'The entire primary page.' };
	return pictures.map((p, i) => ({
		...[page, ...sections, ...shared][i],
		name: p.name,
		group: groupAt(i, sections.length),
		image: p.file,
		rect: { x: p.x, y: p.y, width: p.width, height: p.height }
	}));
}
/** The earlier approved drawing of the primary artboard, or nothing when that revision lacks it. */
async function earlierBoard(request: ChangeRequest, revision: string) {
	const tree = await CommitTreeAdapter.open(request.root, revision);
	const html = await tree.read(request.design.artboards[0].path).catch(() => null);
	if (html === null) return null;
	await showArtboard(request.page, fillArtboardPlaceholders(html));
	return request.page.screenshot({ animations: 'disabled' });
}
/**
 * Plans a change to a page that already exists: compares the new design with the earlier approved
 * one, links every part to existing code and decides keep, adapt, new or replace. Returns nothing
 * for a page planned from scratch.
 */
export async function planChange(request: ChangeRequest): Promise<ChangePlan | undefined> {
	const { root, name, kind, design, session } = request;
	const context = await readChangeContext(root, name, kind, design);
	if (!context) return undefined;
	const parts = plannedParts(request),
		whole = [{ ...parts[0].rect }];
	const earlier = context.basis.previous && (await earlierBoard(request, context.basis.previous));
	const regions = earlier ? await changedRegions(request.page, earlier, request.board) : whole;
	if (earlier) await writeFile(join(session.run, 'earlier-artboard-0.png'), earlier);
	const facts = { context, regions };
	const rows = decideChangeRows(await fitParts(session, parts, facts), facts);
	return { mode: 'change', basis: context.basis, regions, rows };
}
