import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { planLookArtboard, savePlanRender } from './partLookFixture';
import { pillArtboard, pillElements, pillSheet, pillTheme } from './partMeasureFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
const env = { PATH, HOME, TMPDIR, LD_LIBRARY_PATH };
const planned = async () => {
	workspace = await partTesterWorkspace();
	const plan = await planLookArtboard(
		workspace.root,
		{ phone: false, theme: pillTheme },
		pillSheet
	);
	// The tree as the plan stores it, whatever this checkout would measure.
	const tree = join(workspace.root, realPlanFolder, 'elements.json');
	writeFileSync(tree, JSON.stringify(pillElements));
	return plan;
};

/*
 * Plans made with PR #829 (HubHomePage run-C06aDl, HubScheduledDialog run-RSlY8A): the contract
 * stage measured the artboard with an older copy of the plan's own code and called 11 and 1
 * elements moved (the Home nav span 12,62 195x37 against 55,70 42x21; the Paused text run
 * 1314,645 87x25 against 1342,650 49x15). The plan was right: the two readings were not the same.
 */
describe('the drift check measures the artboard as the plan did', () => {
	afterEach(() => workspace?.remove());

	test('a pill label stored with the box of its pill has not moved', async () => {
		const plan = await planned();
		const judge = await fixBuildJudge(workspace.root, plan, env);
		expect(judge?.rows).toBe(rows);
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
			moved?: object[];
			read?: object;
		};
		expect(fixed.moved).toBeUndefined();
		expect(JSON.stringify(fixed)).not.toContain('"unread"');
		// The rows say by which scheme the elements were numbered and measured.
		expect(fixed.read).toMatchObject({ scheme: 'body-document-order', elements: 7 });
	}, 120_000);

	test('a plan numbered by a scheme this build does not know is refused, not called moved', async () => {
		const plan = await planned();
		await savePlanRender(workspace.root, pillArtboard, { width: 800, height: 600 });
		const folder = join(workspace.root, realPlanFolder);
		writeFileSync(join(folder, 'elements.json'), JSON.stringify(pillElements));
		const record = join(folder, 'artboard-render.json');
		const saved = JSON.parse(readFileSync(record, 'utf8')) as object;
		writeFileSync(record, JSON.stringify({ ...saved, elementIdScheme: 'dialog-order' }));
		await expect(fixBuildJudge(workspace.root, plan, env)).rejects.toThrow(
			'The plan numbers and measures its elements by a scheme this build does not know (dialog-order, not body-document-order)'
		);
		writeFileSync(record, JSON.stringify({ ...saved, elementIdScheme: 'body-document-order' }));
		expect((await fixBuildJudge(workspace.root, plan, env))?.rows).toBe(rows);
	}, 120_000);
});
