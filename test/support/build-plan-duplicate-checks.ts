import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { checkDesignPlan } from '../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Saved } from './build-plan-instance-checks.types';
import { createTempDirectory } from './temporary';

type SharedRow = Saved['plan']['shared'][number] & { name?: string; usedBy?: string[] };

/** Copies one part's picture box, image bytes, and element pick onto another part in a plan copy. */
async function clonePicture(
	run: string,
	copy: string,
	saved: Saved,
	pair: { from: string; into: string }
) {
	const { plan, table, visual } = saved;
	const pictures = plan.pictures.map((p) => ({ ...p }));
	const src = pictures.findIndex((p) => p.name === pair.from);
	const dst = pictures.findIndex((p) => p.name === pair.into);
	const { x, y, width, height, sha256 } = pictures[src];
	Object.assign(pictures[dst], { x, y, width, height, sha256 });
	await writeFile(join(copy, pictures[dst].file), await readFile(join(run, pictures[src].file)));
	const restated = visual.map((v, i) =>
		i === dst
			? { ...v, sha256, elementIds: visual[src].elementIds, separate: visual[src].separate }
			: v
	);
	return { plan: { ...plan, pictures }, table, visual: restated };
}
const restore = async (
	file: (name: string) => string,
	copy: string,
	saved: Saved,
	name: string
) => {
	const pic = saved.plan.pictures.find((p) => p.name === name)!.file;
	await writeFile(join(copy, pic), await readFile(file(pic)));
};
const withUsedBy = (plan: Saved['plan'], part: string, usedBy: string[]): Saved['plan'] => ({
	...plan,
	shared: (plan.shared as SharedRow[]).map((s) => (s.name === part ? { ...s, usedBy } : s))
});
/**
 * The scripted plan check refuses duplicate pictures between two main sections, between two peer
 * shared parts, or between a container shared part and one of its child rows (Task list == Scheduled
 * task row), while still allowing a frame wrapper used by a concrete card and main/shared overlap.
 */
export async function checkDuplicateCrops(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const table = (await readFile(file('plan.txt'), 'utf8')).slice(0, -1);
	const saved: Saved = {
		plan: (await read('run.json')).result,
		table,
		visual: (await read('check.json')).visual
	};
	const copy = await createTempDirectory('plan-duplicate-');
	try {
		await cp(file(''), copy, { recursive: true });
		// Two main sections cannot picture the exact same box.
		const dupMain = await clonePicture(file(''), copy, saved, {
			from: 'Message actions',
			into: 'Draft field'
		});
		await expect
			.soft(checkDesignPlan(copy, dupMain.plan, dupMain.table, dupMain.visual))
			.rejects.toThrow(/Draft field has the same picture as Message actions/);
		await restore(file, copy, saved, 'Draft field');

		// Two peer shared parts cannot picture the exact same box.
		const dupShared = await clonePicture(file(''), copy, saved, {
			from: 'Draft card',
			into: 'Draft tag'
		});
		await expect
			.soft(checkDesignPlan(copy, dupShared.plan, dupShared.table, dupShared.visual))
			.rejects.toThrow(/Draft tag has the same picture as Draft card/);
		await restore(file, copy, saved, 'Draft tag');

		// A list container duplicating one of its child rows (Task list == Scheduled task row) is refused.
		const dupList = await clonePicture(file(''), copy, saved, {
			from: 'Commit row',
			into: 'Draft list'
		});
		const listPlan = withUsedBy(dupList.plan, 'Commit row', ['Draft list']);
		await expect
			.soft(checkDesignPlan(copy, listPlan, dupList.table, dupList.visual))
			.rejects.toThrow(/Draft list has the same picture as Commit row/);
		await restore(file, copy, saved, 'Draft list');

		// A frame wrapper used by a concrete card (Card frame usedBy Draft card) may share that card's box.
		const frameOk = await clonePicture(file(''), copy, saved, {
			from: 'Draft card',
			into: 'Panel frame'
		});
		const framePlan = withUsedBy(frameOk.plan, 'Panel frame', ['Draft card']);
		await expect
			.soft(checkDesignPlan(copy, framePlan, frameOk.table, frameOk.visual))
			.resolves.toMatchObject({ passed: true });
	} finally {
		await rm(copy, { recursive: true, force: true });
	}
}
