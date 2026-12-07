import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { seedLayoutPages } from './support/build-plan-layout-fixture';
import { checkDesignPlan } from '../src/commands/development-tooling/build-command/checkDesignPlan';

type LayoutEntry = {
	id: string;
	layoutRole: string;
	kind: string;
	name: string;
	decision: string;
	designMatch: string | null;
	source?: string | null;
	backdrop?: boolean;
	rect?: { x: number; y: number; width: number; height: number };
	viewport?: { width: number; height: number };
	artboard?: string;
	artboardIndex?: number;
	slot?: { name: string; x: number; y: number; width: number; height: number } | null;
	image: string;
};

test(
	'plan drops top-bar, records layout slots and PhoneTabBar, and reuses layout ids across pages',
	() =>
		withTempRepo(async ({ root, git }) => {
			const env = await seedLayoutPages(root, git);
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const homeLayouts: LayoutEntry[] = home.layout ?? [];
			expect(homeLayouts.some((l) => l.layoutRole === 'top-bar')).toBe(false);
			expect(homeLayouts.map((l) => [l.id, l.layoutRole, l.kind, l.decision])).toEqual([
				['Sidebar', 'sidebar', 'layout', 'new'],
				['PageHeader', 'page-header', 'layout', 'new'],
				['PhoneTabBar', 'phone-tab-bar', 'layout', 'new']
			]);
			const sidebar = homeLayouts.find((l) => l.layoutRole === 'sidebar')!;
			expect(sidebar.slot).toEqual({
				name: 'page-content',
				x: 220,
				y: 0,
				width: 1220,
				height: 900
			});
			const sidebarPic = home.pictures.find((p: { file: string }) => p.file === sidebar.image);
			expect(sidebarPic).toMatchObject({ x: 0, y: 0, width: 1440, height: 900 });
			const phoneTab = homeLayouts.find((l) => l.layoutRole === 'phone-tab-bar')!;
			expect(phoneTab).toMatchObject({
				id: 'PhoneTabBar',
				layoutRole: 'phone-tab-bar',
				rect: { x: 0, y: 763, width: 390, height: 81 },
				viewport: { width: 390, height: 844 },
				artboardIndex: 1,
				slot: null
			});
			const dialog = JSON.parse(
				(await runHarness(['plan', 'page', 'HubDialogPage', '--json'], root, true, env)).stdout
			);
			const dialogLayouts: LayoutEntry[] = dialog.layout ?? [];
			expect(dialogLayouts.some((l) => l.layoutRole === 'top-bar')).toBe(false);
			expect(dialogLayouts.map((l) => [l.id, l.layoutRole, l.decision, l.designMatch])).toEqual([
				['Sidebar', 'sidebar', 'reuse', 'HubHomePage/Sidebar'],
				['DialogFrame', 'dialog-frame', 'new', null],
				['PageHeader', 'page-header', 'reuse', 'HubHomePage/PageHeader']
			]);
			const dialogFrame = dialogLayouts.find((l) => l.layoutRole === 'dialog-frame')!;
			expect(dialogFrame.slot).toMatchObject({ name: 'dialog-body', x: 920, y: 68, width: 520 });
			expect(dialogLayouts.find((l) => l.layoutRole === 'page-header')?.slot).toBeNull();
		}),
	90000
);

test(
	'plan reuses an existing app layout component when present in the codebase',
	() =>
		withTempRepo(async ({ root, git }) => {
			const env = await seedLayoutPages(root, git);
			const sidebarPath = 'packages/hub/src/components/shared-primitives/Sidebar.svelte';
			await mkdir(join(root, 'packages/hub/src/components/shared-primitives'), { recursive: true });
			await writeFile(join(root, sidebarPath), '<aside>Sidebar</aside>\n');
			git('add', sidebarPath);
			git('commit', '-qm', 'existing app Sidebar');
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const sidebar = (home.layout ?? []).find((l: LayoutEntry) => l.layoutRole === 'sidebar');
			expect(sidebar).toMatchObject({
				id: 'Sidebar',
				decision: 'reuse',
				source: sidebarPath
			});
		}),
	90000
);

test(
	'checker fails when a page redraws a layout part or creates a duplicate layout component',
	() =>
		withTempRepo(async ({ root, git }) => {
			const env = await seedLayoutPages(root, git);
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const runDir = join(root, home.imageFolder);
			const tableText = (await readFile(join(runDir, 'plan.txt'), 'utf8')).trimEnd();
			const visual = JSON.parse(await readFile(join(runDir, 'visual-review.json'), 'utf8'));
			const redrawnMain = {
				...home,
				main: [home.main[0], { ...home.main[1], name: 'Sidebar' }]
			};
			await expect(checkDesignPlan(runDir, redrawnMain, tableText, visual)).rejects.toThrow(
				/redraws layout/i
			);
			const redrawnShared = {
				...home,
				shared: [{ ...home.shared[0], name: 'Sidebar nav' }]
			};
			await expect(checkDesignPlan(runDir, redrawnShared, tableText, visual)).rejects.toThrow(
				/redraws layout/i
			);
			const existingLayouts = [
				{ id: 'Sidebar', layoutRole: 'sidebar' as const, match: 'OtherPage/Sidebar', source: null }
			];
			await expect(
				checkDesignPlan(runDir, { ...home, existingLayouts }, tableText, visual)
			).rejects.toThrow(/already exists/i);
		}),
	90000
);
