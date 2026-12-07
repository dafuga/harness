import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import {
	inspectPlanBoard,
	saveRenderedArtboard
} from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { lookArtboard, planLookArtboard } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({
	PATH: process.env.PATH,
	HOME: process.env.HOME,
	TMPDIR: process.env.TMPDIR,
	LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH
});

describe('plan stored render looks', () => {
	afterEach(() => workspace?.remove());

	test('a plan that saved its measured looks builds from them even when fonts wrap differently later', async () => {
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const viewport = { width: 800, height: 600 };
		const measured = await inspectPlanBoard(workspace.root, lookArtboard, async (page) => {
			await page.setViewportSize(viewport);
			return { elements: await renderedCropBoxes(page), looks: await pageLooks(page) };
		});
		const show = ['rev-parse', 'HEAD:designs/lists/ListDesktop.html'];
		const blob = String(execFileSync('git', show, { cwd: workspace.root })).trim();
		const run = join(workspace.root, realPlanFolder);
		await saveRenderedArtboard(
			run,
			{ path: 'designs/lists/ListDesktop.html', blob },
			{
				html: lookArtboard,
				viewport,
				elements: measured.elements,
				looks: measured.looks,
				picture: { file: 'artboard-0.png' }
			}
		);
		// Simulate a build host whose fonts render much wider so a live re-render would wrap and fail.
		writeFileSync(
			join(run, 'artboard-0.html'),
			lookArtboard.replace('font: 14px/20px sans-serif;', 'font: 28px/36px serif;')
		);
		const judge = await fixBuildJudge(workspace.root, plan, env());
		expect(judge?.rows).toBe(rows);
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
			look?: string;
			moved?: object[];
			parts: { part: string; rows: { look?: object }[] }[];
		};
		expect(fixed.look).toBeUndefined();
		expect(fixed.moved).toBeUndefined();
		const card = fixed.parts.find((part) => part.part === 'Done card')!;
		expect(card.rows.filter((row) => row.look)).toHaveLength(7);
		// Mutating elements.json invalidates the stored looks digest so tampering still refuses.
		const tree = join(run, 'elements.json');
		const tampered = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
		tampered[1].rect.x += 2;
		writeFileSync(tree, JSON.stringify(tampered));
		await expect(fixBuildJudge(workspace.root, plan, env())).rejects.toThrow(
			/The design's look could not be read/
		);
	}, 120_000);
});
