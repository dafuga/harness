import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { holdCrops, realPlanFiles, realPlanFolder } from './partTesterFixture';

const page = 'HubListDetailPage';
const artboard = 'designs/lists/ListDesktop.html';
const drawnElements = () =>
	(
		realPlanFiles().elements as unknown as {
			id: string;
			parent: string;
			rect: { x: number; y: number; width: number; height: number };
		}[]
	).filter((element) => element.id.startsWith('e'));

/**
 * The real plan's elements as empty boxes at the plan's own rectangles. An id is a position in
 * the document, so hidden fillers stand where the real artboard has elements the plan left out.
 * A see-through image as background keeps every fill unread, neither a colour nor clearly none:
 * nothing of the real design's colours or styles is claimed.
 */
export function replicaArtboard(elements = drawnElements()) {
	let next = 1;
	const draw = (element: (typeof elements)[number], from: { x: number; y: number }): string => {
		let fillers = '';
		for (; next < Number(element.id.slice(1)); next++) fillers += '<i hidden></i>';
		next++;
		const { x, y, width, height } = element.rect;
		const inside = elements.filter((child) => child.parent === element.id);
		const place = `left:${x - from.x}px;top:${y - from.y}px;width:${width}px;height:${height}px`;
		return `${fillers}<div style="${place}">${inside.map((child) => draw(child, element.rect)).join('')}</div>`;
	};
	const roots = elements.filter((element) => element.parent === '-');
	return `<!doctype html><html><head><meta name="artboard-size" content="1440x900" />
<style>body { margin: 0; } div { position: absolute; box-sizing: border-box; background: linear-gradient(transparent, transparent); }</style>
</head><body>${roots.map((root) => draw(root, { x: 0, y: 0 })).join('')}</body></html>`;
}

/**
 * Approve a stand-in for the real list design in a fixture workspace, so the contract stage can
 * read a look for the real plan on any computer: boxes hold no text, so no font moves them. The
 * plan's loose text runs (t ids) are left out of its tree: only a font could draw them in place.
 * Every part of the plan gets a picture in the plan folder, as a plan run leaves one.
 */
export async function approveRealReplica(root: string) {
	const git = (...args: string[]) => String(execFileSync('git', args, { cwd: root })).trim();
	mkdirSync(join(root, dirname(artboard)), { recursive: true });
	writeFileSync(join(root, artboard), replicaArtboard());
	git('add', artboard);
	git('commit', '-q', '-m', 'feat: a stand-in for the approved list design');
	const board = { name: 'A list', path: artboard, blob: git('rev-parse', `HEAD:${artboard}`) };
	const approved = {
		...{ version: 1, page, decision: 'approved', approvalItem: 'sbk6zejn71' },
		...{ revision: git('rev-parse', 'HEAD'), artboards: [board], library: [] }
	};
	mkdirSync(join(root, 'designs/pages'), { recursive: true });
	writeFileSync(join(root, `designs/pages/${page}.json`), JSON.stringify(approved));
	// The tree keeps the real plan's elements, each with the box the plan's own measuring reads
	// from the stand-in on this computer: a plan and its artboard always agree on the reading.
	const read = await inspectPlanBoard(root, replicaArtboard(), async (board) => {
		await board.setViewportSize({ width: 1440, height: 900 });
		return renderedCropBoxes(board);
	});
	const now = new Map(read.map((element) => [element.id, element.rect]));
	const tree = drawnElements().map((element) => ({
		...element,
		rect: now.get(element.id) ?? element.rect
	}));
	writeFileSync(join(root, realPlanFolder, 'elements.json'), JSON.stringify(tree));
	const { run } = realPlanFiles();
	holdCrops(root, [...run.main, ...run.shared]);
}
