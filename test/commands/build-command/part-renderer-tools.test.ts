import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { isExpectedCliError } from '../../../src/core/errors';

const project = { root: 'packages/hub', styles: [], html: '' };

/** What a step of the tester throws, or nothing when it finishes. */
const failure = (step: Promise<unknown>) =>
	step.then(
		() => undefined,
		(error: unknown) => error as Error
	);

/** A plain one-line error that names the missing tool and says what to do about it. */
function expectPlainLine(error: Error | undefined) {
	expect(isExpectedCliError(error)).toBe(true);
	expect(error?.message).toMatch(/^The part tester could not load vite\b/);
	expect(error?.message).toMatch(/install/i);
	expect(error?.message.split('\n')).toHaveLength(1);
}

// The CLI is bundled without Vite, so a checkout or install that lacks it must hear so in one
// plain line when the tester first needs it, not fail to start or print a module loader's stack.
beforeEach(() => {
	vi.doMock('vite', () => {
		throw new Error("Cannot find package 'vite' imported from the tester\n    at load");
	});
});
afterEach(() => {
	vi.doUnmock('vite');
	vi.resetModules();
});

test('a renderer that cannot load Vite says so in one plain line', async () => {
	const { openPartRenderer } =
		await import('../../../src/commands/development-tooling/build-command/part-tester/renderPart');
	expectPlainLine(await failure(openPartRenderer(process.cwd(), project)));
});

test('the in-page script bundler that cannot load Vite says so in one plain line', async () => {
	const { partSightScript } =
		await import('../../../src/commands/development-tooling/build-command/part-tester/partSightScript');
	expectPlainLine(await failure(partSightScript()));
});
