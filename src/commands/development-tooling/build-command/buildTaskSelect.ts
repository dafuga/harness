// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { built } from './buildTaskWaves';
import type { BuildPart, TaskBuild } from './buildTask.types';

/** Pure: validate `--parts`, returning selected plan names in plan order, or undefined when omitted. */
export function selectedParts(parts: BuildPart[], raw: string | undefined): string[] | undefined {
	if (raw === undefined) return undefined;
	const available = parts.map((part) => JSON.stringify(part.name)).join(', ');
	const names = raw
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
	if (!names.length)
		throw new ExpectedCliError(`--parts names no part. The plan's parts are: ${available}.`);
	const byName = new Map(parts.map((part) => [part.name, part]));
	for (const name of names) {
		if (!byName.has(name))
			throw new ExpectedCliError(
				`--parts names ${JSON.stringify(name)}, which the plan does not have. The plan's parts are: ${available}.`
			);
	}
	const chosen = new Set(names);
	const ordered = parts.filter((part) => chosen.has(part.name));
	for (const part of ordered) {
		for (const childName of part.uses) {
			const child = byName.get(childName);
			if (child && !chosen.has(child.name) && !built(child))
				throw new ExpectedCliError(
					`A selected part composes a part that is neither selected nor built: ${JSON.stringify(part.name)} composes ${JSON.stringify(child.name)}. Add it to --parts.`
				);
		}
	}
	return ordered.map((part) => part.name);
}

/** Pure: the parts in scope for this build, in plan order. */
export function activeParts(build: TaskBuild): BuildPart[] {
	if (!build.selected) return build.parts;
	const chosen = new Set(build.selected);
	return build.parts.filter((part) => chosen.has(part.name));
}
