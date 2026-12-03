// @harness-uid u_kw7hf3onif
/** A workspace test runs through its package's test entrypoint, which prepares SvelteKit first. */
export function workerTestArgv(test: string) {
	const workspace = /^(packages\/[^/]+)\/(.+)$/.exec(test);
	return workspace
		? ['bun', 'run', '--cwd', workspace[1], 'test:unit', workspace[2]]
		: ['bun', 'x', 'vitest', 'run', test];
}
