import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
	reviewedVisualCatalog,
	type ReviewedVisualEntry
} from '../src/commands/development-tooling/factory-command/factoryUiVisualCatalog';
import {
	reviewedVisualEntry,
	visualChecklist
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';

// From the approved identities and committed plans, independently of the catalog.
// Each hash covers the six values in pin order, then sorted [part, target] pairs.
const approved = {
	Plans: 'd9aed712bfa71fdd47bb5de7c1f21141192a7436612e7939c217d55faa5d144e',
	ProjectDetail: 'b80c0a5eb51b010a7a32e95277bf06eae3b50a7c7ffd2702f14e984703e28b42',
	Reminders: 'ef892fc2a0c695f8d02c7376bf731f77143b0cff3f190a67e3bc70e56ebc0464',
	Agents: 'd09f1a319d535b7e7b15c0df0729d0c939792894a00580649cef9b7b39178e82',
	Home: 'b37ea76324796a43c88e90bc0e59018c635bd191d0f79a2071c8b50ae7bab3e1',
	Vault: 'a1daf4f9d2241addc58556a9bef87b92398f3ed238e51fbc5a0bb8afe767d801',
	NeedsYouAnswer: '58762565c2fe823d9f56c076cec6757b998a5f4242174c34b002e1fa1610afba',
	Tasks: '55f7429948fdd8a900c1c89345a3d43b826109e5b93cc9d8f18a9bd28298ba3c',
	Projects: 'c28fff40eea7d1bb10c20ad35a5f8df9318cae54961b4f2137deccc08f5a9e29',
	Scheduled: '37587e9da2f64e7f4d5d472024a84619e50000138c66e9e07db7216a7f813d9c',
	TaskDetail: 'f107ae54425b259c5824e937de168e385106d1c232ba268cd89db6f0ff185dee',
	Settings: '1c41f2e802f167deb252182c7e1fb5147f1ef5f8d33d610576a363a633652ec9'
};
const pins = [
	'item',
	'name',
	'planCommit',
	'planSha256',
	'sheetSha256',
	'responsiveSheetSha256'
] as const;
function digest(value: unknown) {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function identity(entry: ReviewedVisualEntry) {
	const pairs = entry.rows.map(({ part, target }) => [part, target]).sort();
	return digest([...pins.map((key) => entry[key]), pairs]);
}

it('registers exactly the twelve approved designs and 39 part and target pairs', () => {
	expect(reviewedVisualCatalog.map((row) => row.name).sort()).toEqual(Object.keys(approved).sort());
	expect(reviewedVisualCatalog.flatMap((row) => row.rows)).toHaveLength(39);
});

it.each(Object.entries(approved))(
	'binds %s to its light theme and only its reviewed components',
	(name, fingerprint) => {
		const entry = reviewedVisualCatalog.find((candidate) => candidate.name === name)!;
		expect(entry).toBeDefined();
		expect(identity(entry)).toEqual(fingerprint);
		const { rows, theme, ...design } = entry;
		expect(theme).toBe('light');
		expect(reviewedVisualEntry({ ...design, theme: 'dark', rows: [] })).toBe(entry);
		for (const missing of [undefined, []])
			expect(() => visualChecklist(design, missing)).toThrow(/pinned checklist/);
		for (const row of rows) {
			const judge = {
				part: row.part,
				target: row.target,
				planSha256: design.planSha256,
				appAcceptance: 'passed'
			};
			expect(visualChecklist(design, [judge])).toEqual({
				'visual checklist': {
					scope: 'isolated component',
					appAcceptance: 'unobserved',
					rows: [row]
				}
			});
			expect(row.componentChecks.length).toBeGreaterThan(0);
			expect(row.appChecks.length).toBeGreaterThan(0);
			expect(() => visualChecklist(design, [{ ...judge, target: row.target + '.other' }])).toThrow(
				/pinned checklist/
			);
			expect(() => visualChecklist(design, [{ ...judge, part: row.part + '-other' }])).toThrow(
				/pinned checklist/
			);
		}
	}
);

it.each(Object.keys(approved))(
	'rejects every swapped %s pin and leaves an unknown plan unregistered',
	(name) => {
		const entry = reviewedVisualCatalog.find((candidate) => candidate.name === name)!;
		const other = reviewedVisualCatalog.find((candidate) => candidate.name !== name)!;
		expect(entry).toBeDefined();
		for (const key of pins) {
			const swapped = { ...entry, [key]: other[key] };
			expect(() => reviewedVisualEntry(swapped), key).toThrow(/pinned checklist/);
			expect(() => visualChecklist(swapped, entry.rows), key).toThrow(/pinned checklist/);
		}
		const unknown = { ...entry, planSha256: '0'.repeat(64) };
		expect(reviewedVisualEntry(unknown)).toBeUndefined();
		expect(visualChecklist(unknown, entry.rows)).toEqual({});
	}
);

it('preserves the original Home projection from #1739', () => {
	const home = reviewedVisualCatalog.find((entry) => entry.name === 'Home')!;
	const projection = visualChecklist(home, home.rows);
	expect(digest(projection['visual checklist'])).toBe(
		'baa13659c3f36166af830009098f8cfe07771ae88ab47175791f30a5e5078cdf'
	);
});

it('keeps Agents reference content separate from live scope and chat acceptance', () => {
	const agents = reviewedVisualCatalog.find((entry) => entry.name === 'Agents');
	expect(agents).toBeDefined();
	const [page, tile, heading] = agents!.rows;
	expect(() => visualChecklist(agents, [{ part: page.part, target: tile.target }])).toThrow(
		/pinned checklist/
	);
	const layout = page.componentChecks.join(' ');
	for (const text of ['Agents', 'Your team, ready when you are.', '4/2/2', '1440', '768', '390'])
		expect(layout).toContain(text);
	const card = tile.componentChecks.join(' ');
	for (const text of [
		'Chief of Staff',
		'Chief on phone',
		'Astra',
		'Ember',
		'Terra',
		'gold',
		'icon',
		'state',
		'task',
		'Open chat',
		'forms'
	])
		expect(card).toContain(text);
	expect(heading.componentChecks.join(' ')).toMatch(/title.*groups/);
	expect(heading.componentChecks.join(' ')).not.toMatch(/Open chat|Astra/);
	const integration = page.appChecks.join(' ');
	for (const text of [
		'HubHome',
		'HubPersonalWorkspace',
		'HubPersonalAgentsView',
		'Work / Personal',
		'Chief on phone',
		'scoped'
	])
		expect(integration).toContain(text);
	const action = tile.appChecks.join(' ');
	for (const text of ['Open chat', 'selected agent', 'single chat overlay', 'no new composer'])
		expect(action).toContain(text);
});

it('separates selected project data and navigation from app tiles and the shared frame', () => {
	const entry = reviewedVisualCatalog.find(({ name }) => name === 'ProjectDetail');
	expect(entry).toBeDefined();
	const [page, tile, frame] = entry!.rows;
	expect(() => visualChecklist(entry, [{ part: tile.part, target: page.target }])).toThrow(
		/pinned checklist/
	);
	const layout = page.componentChecks.join(' ');
	for (const text of [
		'Back to Projects',
		'Open project',
		'Apps',
		'Change history',
		'3/3/2',
		'zero'
	])
		expect(layout).toContain(text);
	expect(tile.componentChecks.join(' ')).toMatch(/icon.*name.*platform.*Open/);
	expect(tile.appChecks.join(' ')).toContain('destination');
	expect(frame.componentChecks.join(' ')).toMatch(/section.*children/);
	expect(page.appChecks.join(' ')).toMatch(/HubHomeDialogs.*HubHomeProjects/);
	expect(frame.appChecks.join(' ')).toContain('Chief on phone');
});

it('keeps the single Reminders heading in app acceptance even with the tile part name', () => {
	const entry = reviewedVisualCatalog.find(({ name }) => name === 'Reminders');
	expect(entry).toBeDefined();
	const [tile, page, button] = entry!.rows;
	expect(() => visualChecklist(entry, [{ part: tile.part, target: page.target }])).toThrow(
		/pinned checklist/
	);
	expect(tile.componentChecks.join(' ')).toMatch(/time.*project.*title.*Open/);
	for (const row of entry!.rows)
		expect(row.componentChecks.join(' ')).not.toMatch(/heading|Today/i);
	expect(tile.appChecks.join(' ')).toMatch(/Done.*Snooze/);
	expect(page.componentChecks.join(' ')).toContain('4/2/2');
	const app = page.appChecks.join(' ');
	for (const text of [
		'single Reminders heading',
		'Europe/Lisbon',
		'Today',
		'Work / Personal',
		'HubBuiltReminders',
		'Chief on phone'
	])
		expect(app).toContain(text);
	expect(button.componentChecks.join(' ')).toMatch(/label.*onclick/);
	expect(button.appChecks.join(' ')).toMatch(/New reminder.*full width.*creation/);
});

it('keeps Plans progress on the tile and live scope and actions in app acceptance', () => {
	const plans = reviewedVisualCatalog.find(({ name }) => name === 'Plans')!;
	const [page, tile, frame] = plans.rows;
	const crossed = [{ part: tile.part, target: page.target }];
	expect(() => visualChecklist(plans, crossed)).toThrow(/pinned checklist/);
	expect(page.componentChecks.join(' ')).toMatch(
		/Plans.*count.*Project plans, progress and next steps.*4\/2\/2/
	);
	expect(page.appChecks.join(' ')).toMatch(
		/HubHome.*HubPersonalWorkspace.*HubHomeDialogs.*HubHomePlans.*scope.*Chief on phone/
	);
	expect(tile.componentChecks.join(' ')).toMatch(
		/project.*status.*title.*completed.*total.*dark gold.*zero.*unavailable/
	);
	expect(tile.appChecks.join(' ')).toMatch(/Open steps.*selected plan/);
	expect(frame.componentChecks.join(' ')).toMatch(/CardFrame unchanged.*heading.*count.*rows/);
	expect(frame.componentChecks.join(' ')).not.toMatch(/Open steps|progress/);
});
