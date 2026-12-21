// @harness-uid u_d4dff5ohr2
import type { FactoryModuleEntry } from './factoryModules.types';

/** The shared factory modules. Look here before building a step. */
const modules: readonly FactoryModuleEntry[] = [
	{
		name: 'check-access',
		job: 'Decide who may act',
		inputs: ['session', 'ownerId'],
		outputs: ['allowed or reason'],
		file: 'packages/factory-runtime/src/modules/checkAccess.ts'
	},
	{
		name: 'validate-input',
		job: 'Check one typed input',
		inputs: ['input'],
		outputs: ['value or refused'],
		file: 'packages/factory-runtime/src/modules/validateInput.ts'
	},
	{
		name: 'reserve-limit',
		job: 'Hold a capped amount and settle it',
		inputs: ['configured limit', 'amount'],
		outputs: ['held or refused', 'settlement'],
		file: 'packages/factory-runtime/src/modules/reserveLimit.ts'
	},
	{
		name: 'read-source',
		job: 'Read through an adapter and check the shape',
		inputs: ['adapter'],
		outputs: ['value'],
		file: 'packages/factory-runtime/src/modules/readSource.ts'
	},
	{
		name: 'send-command',
		job: 'Send a command once and classify the reply',
		inputs: ['send'],
		outputs: ['reply, rejected or lost'],
		file: 'packages/factory-runtime/src/modules/sendCommand.ts'
	},
	{
		name: 'confirm-receipt',
		job: 'Accept only a listed outcome proved by a receipt',
		inputs: ['receipt', 'match'],
		outputs: ['outcome or unconfirmed'],
		file: 'packages/factory-runtime/src/modules/confirmReceipt.ts'
	},
	{
		name: 'respond',
		job: 'Reply with private JSON and mapped refusals',
		inputs: ['body or reason'],
		outputs: ['Response'],
		file: 'packages/factory-runtime/src/modules/respond.ts'
	}
];

export function listFactoryModules(): readonly FactoryModuleEntry[] {
	return modules;
}

export function findFactoryModule(name: string): FactoryModuleEntry | undefined {
	return modules.find((entry) => entry.name === name);
}

/** Factories using a module, read from their imports rather than listed by hand. */
export function factoriesUsingModule(
	name: string,
	sources: Readonly<Record<string, string>>
): string[] {
	const file = findFactoryModule(name)?.file.split('/').pop()?.replace('.ts', '');
	if (!file) return [];
	const imported = new RegExp(`from '@dafuga01/factory-runtime/modules/${file}'`);
	return Object.keys(sources)
		.filter((factory) => imported.test(sources[factory]))
		.sort();
}
