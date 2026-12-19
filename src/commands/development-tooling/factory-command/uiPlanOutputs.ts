const files = ['plan.txt', 'plan.md', 'check.json', 'run.json'];

// The generated writer uses run-relative paths but the publisher passes four bare names.
// Only join a complete, unambiguous set. The host still verifies each byte against its write log.
export function uiPlanOutputs() {
	const written = new Set<string>();
	const directories = new Set<string>();
	return {
		record(path: unknown) {
			if (typeof path !== 'string') return;
			const match = /^(output\/build-plans\/[\w-]+\/run-[0-9]+\/)([^/]+)$/.exec(path);
			if (!match || !files.includes(match[2])) return;
			written.add(path);
			directories.add(match[1]);
		},
		resolve(request: Record<string, unknown>) {
			const paths = request.paths;
			if (!Array.isArray(paths) || paths.length !== files.length || directories.size !== 1)
				return request;
			const [dir] = directories;
			if (!files.every((file) => paths.includes(file) && written.has(dir + file))) return request;
			return { ...request, paths: files.map((file) => dir + file) };
		}
	};
}
