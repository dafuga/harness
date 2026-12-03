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
	image: string;
};

test(
	'plan detects shared layout components and reuses the same layout ids across pages',
	() =>
		withTempRepo(async ({ root, git }) => {
			const env = await seedLayoutPages(root, git);
			const home = JSON.parse(
				(await runHarness(['plan', 'page', 'HubHomePage', '--json'], root, true, env)).stdout
			);
			const homeLayouts: LayoutEntry[] = home.layout ?? [];
			expect(homeLayouts.map((l) => [l.id, l.layoutRole, l.kind, l.decision])).toEqual([
				['Sidebar', 'sidebar', 'layout', 'new'],
				['TopBar', 'top-bar', 'layout', 'new']
			]);
			const dialog = JSON.parse(
				(await runHarness(['plan', 'page', 'HubDialogPage', '--json'], root, true, env)).stdout
			);
			const dialogLayouts: LayoutEntry[] = dialog.layout ?? [];
			expect(dialogLayouts.map((l) => [l.id, l.layoutRole, l.decision, l.designMatch])).toEqual([
				['Sidebar', 'sidebar', 'reuse', 'HubHomePage/Sidebar'],
				['TopBar', 'top-bar', 'reuse', 'HubHomePage/TopBar'],
				['DialogFrame', 'dialog-frame', 'new', null],
				['PageHeader', 'page-header', 'new', null]
			]);
			// Same layout ids on both pages.
			const byRole = (list: LayoutEntry[], role: string) =>
				list.find((l) => l.layoutRole === role)?.id;
			expect(byRole(dialogLayouts, 'sidebar')).toBe(byRole(homeLayouts, 'sidebar'));
			expect(byRole(dialogLayouts, 'top-bar')).toBe(byRole(homeLayouts, 'top-bar'));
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
			// Redrawing TopBar as a main section must fail.
			const redrawnMain = {
				...home,
				main: [home.main[0], { ...home.main[1], name: 'Top bar' }]
			};
			await expect(checkDesignPlan(runDir, redrawnMain, tableText, visual)).rejects.toThrow(
				/redraws layout/i
			);
			// Redrawing Sidebar as a shared component must fail.
			const redrawnShared = {
				...home,
				shared: [{ ...home.shared[0], name: 'Sidebar nav' }]
			};
			await expect(checkDesignPlan(runDir, redrawnShared, tableText, visual)).rejects.toThrow(
				/redraws layout/i
			);
			// Creating a new Sidebar when one already exists must fail.
			const existingLayouts = [
				{ id: 'Sidebar', layoutRole: 'sidebar' as const, match: 'OtherPage/Sidebar', source: null }
			];
			await expect(
				checkDesignPlan(runDir, { ...home, existingLayouts }, tableText, visual)
			).rejects.toThrow(/already exists/i);
		}),
	90000
);
