import { expect, test } from 'vitest';
import { partsInUse } from '../../src/lib/factories/ExplorerFactory.catalogParts';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';

test('keeps an old part only while something outside the old parts reaches it', () => {
	const usedBy = new Map([
		['Page', ['DesktopView']],
		['Row', ['Page']],
		['Icon', ['Row']],
		['Dead', ['DeadParent']],
		['DeadParent', ['Dead']]
	]);
	const old = new Set(['Page', 'Row', 'Icon', 'Dead', 'DeadParent', 'Orphan']);
	expect([...partsInUse(old, usedBy)].sort()).toEqual(['Icon', 'Page', 'Row']);
});

test('lists the design pages and keeps only the old parts the apps still import', () => {
	const snapshot = readLiveProjectParts();
	const pages = snapshot.pages.map((part) => part.name);
	expect(pages).toContain('PlansPage');
	expect(pages).toContain('ComputersPage');
	expect(pages).toContain('TasksPage');
	expect(pages).not.toContain('HubTasksDuetPage');
	expect(pages).not.toContain('HubHomePage');
	const components = snapshot.components.map((part) => part.name);
	expect(components).toContain('TaskCard');
	expect(components).not.toContain('TaskRow');
	expect(components).not.toContain('HubAppShell');
});
