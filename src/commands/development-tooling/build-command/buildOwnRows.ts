// @harness-uid u_kw7hf3onif
import type { BuildPart, TaskBuild } from './buildTask.types';

/**
 * Pure: whether the build takes a part from the shared component list as it is: the plan marked
 * it against the list, the list holds it, and it is judged before any task and never written.
 */
export const reusedAsIs = (part: BuildPart) =>
	Boolean(part.existing) && part.registry?.state === 'reuse';

/** A part this build makes: its check holds it to every row the build fixed for it. */
const judgedInFull = (part: BuildPart) => !part.reused && !part.existing;

/**
 * Pure: the plan names of the parts that compose a part, directly or through other parts, and
 * that this build makes and judges in full, nearest first. They are the parts a reused
 * component's content can be left to: each is held to every row under its own crop.
 */
export function composersOf(build: Pick<TaskBuild, 'parts'>, part: BuildPart): string[] {
	const seen = new Set([part.name]);
	const above: BuildPart[] = [];
	for (let below = [part.name]; below.length; ) {
		const users = build.parts.filter(
			(row) => !seen.has(row.name) && row.uses.some((name) => below.includes(name))
		);
		for (const row of users) seen.add(row.name);
		above.push(...users);
		below = users.map((row) => row.name);
	}
	return above.filter(judgedInFull).map((row) => row.name);
}

/**
 * Pure: what the check of a component reused as it is adds: `--reused` with the parts above it
 * that are judged in full, as a JSON list. The tester then judges it on its own rows and leaves
 * the content rows those parts hold to them. Nothing for any other part.
 */
export const reusedArgv = (build: Pick<TaskBuild, 'parts'>, part: BuildPart) =>
	reusedAsIs(part) ? ['--reused', JSON.stringify(composersOf(build, part))] : [];
