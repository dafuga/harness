// @harness-uid u_kw7hf3onif
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type TaskOperationRef = readonly [string, string, string];

export function tasksApiRouteSource(importPath: string, route: string, method: string): string {
	const id = route === 'list' ? 'undefined' : 'params.taskId';
	return `import { handleTasks } from '${importPath}';
import type { RequestHandler } from './$types';
export const ${method}: RequestHandler = ({ request, params, platform }) => handleTasks(request, '${route}', ${id}, platform?.env);`;
}

export function verifyTasksApiSteps(
	root: string,
	operations: readonly TaskOperationRef[]
): string | undefined {
	for (const [factory, step] of operations) {
		const file = join(root, 'output/built-factories', factory, 'steps', step, `${step}.ts`);
		const source = readFileSync(file, 'utf8');
		if (!new RegExp(`export\\s+async\\s+function\\s+execute${factory}\\s*\\(`).test(source))
			return `${factory}.${step} has no expected execute${factory} entrypoint`;
	}
	return undefined;
}
