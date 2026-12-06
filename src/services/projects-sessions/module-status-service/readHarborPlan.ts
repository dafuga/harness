// @harness-uid u_lighlnloyg
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { ModulePlan } from './moduleStatus.types';
import { passedContractReview } from './contractReview';

const prefix = 'specification/harbor/';
const unitPath = /^specification\/harbor\/units\/([^/]+)\/([^/]+)\.md$/;
const modulePath = /^specification\/harbor\/modules\/([^/_][^/]*)\.md$/;

export async function readHarborPlan(tree: CommitTreeAdapter): Promise<ModulePlan> {
	const files = (await tree.list()).map((item) => item.path);
	const mapPath = prefix + 'MODULES.md';
	if (!files.includes(mapPath)) throw new ExpectedCliError('Harbor module map unavailable');
	const parents = plannedParents(await tree.read(mapPath), files);
	const units = await Promise.all(
		files
			.filter((file) => unitPath.test(file))
			.map(async (file) => ({
				...unitIdentity(file),
				body: await tree.read(file)
			}))
	);
	const total = new Set<string>(),
		written = new Set<string>(),
		reviewed = new Set<string>(),
		landed = new Set<string>();
	const scoped = new Set<string>();
	for (const { parent, unit, body } of units) {
		scoped.add(parent);
		if (unit === 'index') {
			for (const row of breakdownRows(body)) total.add(`${parent}/${row}`);
			continue;
		}
		const id = `${parent}/${unit}`;
		total.add(id);
		written.add(id);
		const verdict = /^\*\*Verified:\*\*\s*(.+)$/im.exec(body)?.[1];
		if (passedContractReview(verdict)) reviewed.add(id);
		if (/^## Coverage\s*\n\s*covered\b/im.test(body)) landed.add(id);
	}
	for (const parent of scoped) parents.delete(parent);
	return {
		total,
		written,
		reviewed,
		landed,
		aliases: harborAliases(total),
		exempt: new Set(),
		unscoped: parents.size
	};
}

function unitIdentity(path: string) {
	const [, parent, unit] = unitPath.exec(path)!;
	return { parent, unit };
}

function plannedParents(map: string, files: string[]) {
	const parents = new Set(files.flatMap((file) => modulePath.exec(file)?.[1] ?? []));
	for (const [, id] of map.matchAll(/^\|\s*\d+\s*\|\s*([\w-]+)\s*\|/gm)) {
		if (id !== 'foundation') parents.add(id);
	}
	for (const [, id] of map.matchAll(/\]\(modules\/([\w-]+)\.md\)/g)) parents.add(id);
	return parents;
}

function breakdownRows(body: string) {
	const table = body.split(/^##\s/m, 1)[0];
	return [...table.matchAll(/^\|\s*`([\w.-]+)`\s*\|/gm)].map((row) => row[1]);
}

function harborAliases(total: Set<string>) {
	const candidates = new Map<string, string[]>();
	for (const id of total) {
		const [parent, unit] = id.split('/');
		for (const alias of [unit, `${parent}-${unit}`, `${parent}.${unit}`])
			candidates.set(alias, [...(candidates.get(alias) ?? []), id]);
	}
	return new Map(
		[...candidates].flatMap(([alias, ids]) => (ids.length === 1 ? [[alias, ids[0]]] : []))
	);
}
