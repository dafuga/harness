import type {
	CropRect,
	Elements,
	RenderedItem
} from '../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { BoardDesign } from '../../src/commands/development-tooling/build-command/designPlanStages.types';
import type { PlannedLayout } from '../../src/commands/development-tooling/build-command/layoutParts.types';
import type {
	RepoModule,
	RepoModuleCatalog
} from '../../src/commands/development-tooling/build-command/moduleCatalog.types';
import {
	privateBrowsersPhoneRows,
	privateBrowsersPrimaryRows
} from './build-plan-private-browsers-rows';

const fixedDesktopRects: Record<string, CropRect> = {
	e51: { x: 224, y: 0, width: 1216, height: 760 },
	e52: { x: 256, y: 24, width: 1152, height: 32 },
	e53: { x: 256, y: 72, width: 1152, height: 248 },
	e54: { x: 256, y: 72, width: 1152, height: 72 },
	e78: { x: 256, y: 160, width: 1152, height: 72 },
	e103: { x: 256, y: 248, width: 1152, height: 72 },
	e128: { x: 256, y: 344, width: 1152, height: 16 }
};
const cardParents = new Set(['e54', 'e78', 'e103']);

function computeRect(
	row: { id: string; parent: string; w: number; h: number },
	board: { w: number; h: number },
	boxes: Map<string, CropRect>,
	cardCols: Map<string, number>
): CropRect {
	if (board.w === 1440 && row.id in fixedDesktopRects) return fixedDesktopRects[row.id];
	const pBox = boxes.get(row.parent);
	if (!pBox) return { x: 0, y: 0, width: Math.min(row.w, board.w), height: Math.min(row.h, board.h) };
	if (board.w === 1440 && cardParents.has(row.parent)) {
		const xOff = cardCols.get(row.parent) ?? 0;
		const width = Math.min(row.w, Math.max(16, pBox.width - xOff));
		cardCols.set(row.parent, xOff + width + 8);
		return { x: pBox.x + xOff, y: pBox.y + 8, width, height: Math.min(row.h, pBox.height - 16) };
	}
	return { x: pBox.x, y: pBox.y, width: Math.min(row.w, pBox.width), height: Math.min(row.h, pBox.height) };
}

function parseElements(tsv: string, boardW: number, boardH: number): Elements {
	const boxes = new Map<string, CropRect>();
	const cardCols = new Map<string, number>();
	return tsv
		.trim()
		.split('\n')
		.map((line): RenderedItem => {
			const [id, parent, tag, role, label, text, size] = line.split('|');
			const [w, h] = size.split('x').map(Number);
			const rect = computeRect({ id, parent, w, h }, { w: boardW, h: boardH }, boxes, cardCols);
			boxes.set(id, rect);
			const painted = tag === 'article' || tag === 'button' || tag === 'aside' || id === 'e69';
			return { id, parent, tag, role, label, text, size, rect, painted, trimmed: false };
		});
}

function repoCatalog50(): RepoModuleCatalog {
	const core: RepoModule[] = [
		{
			path: 'packages/hub/src/services/networking-security/LinkedHomeService.ts',
			summary: 'Reads the Home view of every online computer linked to the signed-in account over encrypted device connect.'
		},
		{
			path: 'packages/hub/src/components/projects-sessions/hubHomeReading.ts',
			summary: 'Starts and refreshes the signed-in Hub Home reading, keeps its last complete snapshot, and stops reads.'
		},
		{
			path: 'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
			summary: 'Provides and retrieves the reactive Svelte context sharing one Hub Home reading, snapshot cache, and live updates.'
		},
		{
			path: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts',
			summary: 'Reads Hub Home and linked computers, opens a current ask document or pinned canvas, and discards stale responses.'
		},
		{
			path: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts',
			summary: 'Reads the authenticated Hub Home projection and exposes its snapshot only when access is granted.'
		},
		{
			path: 'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
			summary: 'Creates a reactive client store for the personal workspace endpoint, managing scope persistence.'
		},
		{
			path: 'packages/hub/src/utils/projects-sessions/browserProjects.ts',
			summary: 'Expose project, membership, invitation and GitHub connection calls for the signed-in browser.'
		}
	];
	const extra: RepoModule[] = Array.from({ length: 43 }, (_, i) => ({
		path: `packages/hub/src/utils/fixture-catalog/module${i + 1}.ts`,
		summary: `Supporting hub utility module ${i + 1} for workspace catalog, projections, notifications, and sync routes.`
	}));
	const entries = [...core, ...extra];
	return { entries, allPaths: new Set(entries.map((e) => e.path)) };
}

function privateBrowsersLayouts(): PlannedLayout[] {
	return [
		{
			id: 'Sidebar',
			kind: 'layout',
			name: 'Sidebar',
			description: 'Shared Hub left navigation rail.',
			layoutRole: 'sidebar',
			decision: 'reuse',
			designMatch: 'Sidebar',
			source: 'packages/hub/src/components/shared-primitives/Sidebar.svelte',
			artboard: 'Private browsers: desktop',
			artboardIndex: 0,
			elementId: 'e2',
			rect: { x: 0, y: 0, width: 224, height: 760 },
			viewport: { width: 1440, height: 760 },
			slot: null,
			backdrop: false,
			image: 'layout-0.png',
			usedBy: ['PrivateBrowsersPage']
		},
		{
			id: 'PhoneTabBar',
			kind: 'layout',
			name: 'Phone tab bar',
			description: 'Shared Hub mobile bottom navigation bar.',
			layoutRole: 'phone-tab-bar',
			decision: 'reuse',
			designMatch: 'PhoneTabBar',
			source: 'packages/hub/src/components/shared-primitives/PhoneTabBar.svelte',
			artboard: 'Private browsers: phone',
			artboardIndex: 1,
			elementId: 'e60',
			rect: { x: 0, y: 720, width: 392, height: 64 },
			viewport: { width: 392, height: 784 },
			slot: null,
			backdrop: false,
			image: 'layout-1.png',
			usedBy: ['PrivateBrowsersPage']
		}
	];
}

/** Exact PrivateBrowsersPage boards, layouts and 50-entry repo catalog matching dcnuc3 run-fTXUmP. */
export function privateBrowsersRunFixture(): { boards: BoardDesign[]; library: BoardDesign[] } {
	const blank = Buffer.from('fixture-png');
	const boards: BoardDesign[] = [
		{
			picture: {
				name: 'Private browsers: desktop',
				file: 'artboard-0.png',
				x: 0,
				y: 0,
				width: 1440,
				height: 760,
				sha256: 'a'.repeat(64),
				bytes: blank
			},
			elements: parseElements(privateBrowsersPrimaryRows, 1440, 760),
			layouts: privateBrowsersLayouts(),
			repoModules: repoCatalog50(),
			sharedLibrary: [
				{ name: 'Action button', aliases: ['action button'], roles: ['action-button'], status: 'EXISTING' },
				{ name: 'Status pill', aliases: ['status pill'], roles: ['status-badge'], status: 'EXISTING' },
				{ name: 'Card frame', aliases: ['card frame'], roles: ['card-frame'], status: 'EXISTING' }
			]
		},
		{
			picture: {
				name: 'Private browsers: phone',
				file: 'artboard-1.png',
				x: 0,
				y: 0,
				width: 392,
				height: 784,
				sha256: 'b'.repeat(64),
				bytes: blank
			},
			elements: parseElements(privateBrowsersPhoneRows, 392, 784)
		}
	];
	return { boards, library: [] };
}
