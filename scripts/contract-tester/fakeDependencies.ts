// @harness-uid u_ftl2cqn5o5
import type { Argument, NodeCase } from './caseSchema.types';
import type { FakeClock } from './fakeClock';
import { createScriptedFakeProviders } from './fakeProvider';

export function fakeDependencies(test: NodeCase, clock?: FakeClock) {
	const harness = createScriptedFakeProviders(test.fakes, { clock });
	const objects = new Map(
		test.providers.map((provider) => [
			provider.id,
			harness.createProxy(provider.id, provider.members)
		])
	);

	return {
		args(input: Argument[], workspace?: string) {
			return input.map((argument) => resolveArgument(argument, objects, workspace, clock));
		},
		callLog: harness.callLog,
		check: harness.check
	};
}

function resolveArgument(
	argument: Argument,
	objects: ReadonlyMap<string, unknown>,
	workspace?: string,
	clock?: FakeClock
) {
	if ('value' in argument) return argument.value;
	if ('undefined' in argument) return undefined;
	if ('clock' in argument) {
		if (!clock) throw new Error('Fake clock was not initialized.');
		return clock;
	}
	if ('workspace' in argument) {
		if (!workspace) throw new Error('Named workspace fixture was not initialized.');
		return workspace;
	}
	if (!objects.has(argument.fake)) throw new Error(`No transcript for ${argument.fake}.`);
	return objects.get(argument.fake);
}
