// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../../core/errors';

/**
 * Load a build tool the tester drives, such as Vite, when a step first needs it. The name reaches
 * `import()` as a value, so bundling `src/cli/index.ts` leaves the package and its optional native
 * packages out of the CLI: the tool is resolved from where Harness runs. A tool that cannot be
 * loaded is one plain line with the loader's reason, not a stack.
 */
export async function loadBuildTool<Tool>(name: string): Promise<Tool> {
	try {
		return (await import(name)) as Tool;
	} catch (error) {
		// Bun's resolve failure is not an Error, but it carries the same message.
		const { message } = (error ?? {}) as { message?: unknown };
		const [reason] = String(message ?? error).split('\n');
		throw new ExpectedCliError(
			`The part tester could not load ${name} (${reason}). Install it where Harness runs: bun add -d ${name}`
		);
	}
}
