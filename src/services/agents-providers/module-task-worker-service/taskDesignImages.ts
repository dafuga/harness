// @harness-uid u_7azx2rtrnn
import { existsSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import type { ModuleTask } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

/**
 * The design pictures a task names, as files in its working folder: the committed ones that are
 * there, and none that lies outside the folder. A picture that is missing is left out; the
 * task's brief still names its path.
 */
export function taskDesignImages(worktree: string, task: Pick<ModuleTask, 'designImages'>) {
	const root = resolve(worktree);
	const inside = (path: string) => {
		const from = relative(root, path);
		return from !== '' && !from.startsWith('..') && !isAbsolute(from);
	};
	return (task.designImages ?? [])
		.map((path) => resolve(root, path))
		.filter((path) => inside(path) && existsSync(path));
}
