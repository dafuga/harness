// @harness-uid u_zn5zrf4qwq
import { strict as assert } from 'node:assert';
import { buildProgram } from '../src/cli/program';
import { loadCliProgram } from '../src/cli/loadCliProgram';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { factoryAiModelConfig } from '../src/configs/agents-providers/factoryAiModelConfig';
assert.equal(factoryAiModelConfig.model, 'muse-ember-1.1');
delete process.env.HARNESS_BUILD_MOCK;
const full = buildProgram();
assert.equal((await loadCliProgram([])).helpInformation(), full.helpInformation());
for (const family of ['design', 'plan', 'build', 'test']) {
	const root = await loadCliProgram([family]);
	const group = root.commands.find((c) => c.name() === family)!;
	assert.equal(
		group.helpInformation(),
		full.commands.find((c) => c.name() === family)!.helpInformation()
	);
	const commands = group.commands;
	assert.equal(
		commands.some((c) => c.name() === 'compose'),
		family !== 'test'
	);
	const names = commands
		.filter((c) => c.options.some((o) => o.long === '--model'))
		.map((c) => c.name());
	if (family !== 'test') assert(names.includes('factory') && names.includes('page'));
	for (const name of names) {
		const c = commands.find((cmd) => cmd.name() === name)!;
		// Replace only the execution body. Exercise the real Commander parser and resolution hooks.
		const args = c.registeredArguments.filter((a) => a.required).map(() => 'Plans');
		for (const o of c.options.filter((o) => o.mandatory)) args.push(o.long!, 'fixture');
		let called = false;
		c.action(() => {
			called = true;
			assert.equal(c.opts().model, 'muse-ember-1.1');
			assert.equal(factoryCommandModel(c.opts()), 'muse-ember-1.1:medium');
		});
		await root.parseAsync([family, name, ...args], { from: 'user' });
		assert(called);
	}
	console.log(family, names.join(', ') || 'no model flag');
}
for (const flags of [['--model', 'claude-haiku-5-5'], ['--mock']]) {
	const root = await loadCliProgram(['design']);
	const page = root.commands
		.find((c) => c.name() === 'design')!
		.commands.find((c) => c.name() === 'page')!;
	page.action(() => {
		assert.equal(page.opts().model, flags[1]);
	});
	await root.parseAsync(['design', 'page', 'Plans', ...flags], { from: 'user' });
}
