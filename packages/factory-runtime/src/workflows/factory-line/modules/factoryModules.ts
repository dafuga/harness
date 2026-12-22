// @harness-uid u_d4dff5ohr2
import type { FactoryModuleEntry } from './factoryModules.types';

/** The shared factory modules. Look here before building a step. */
const modules: readonly FactoryModuleEntry[] = [
	{
		name: 'check-access',
		job: 'Decide who may act',
		inputs: ['session', 'ownerId'],
		outputs: ['allowed or reason'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/checkAccess.ts'
	},
	{
		name: 'apply-change-once',
		job: 'Apply a change once',
		inputs: ['change', 'store', 'transition'],
		outputs: ['applied or reason'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/applyChangeOnce.ts'
	},
	{
		name: 'check-own-computer-key',
		job: 'Let a computer in only on its own key',
		inputs: ['verified caller', 'computer'],
		outputs: ['computer or refused'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/checkOwnComputerKey.ts'
	},
	{
		name: 'check-can-open-project',
		job: 'Let a read go on only if you can open that project',
		inputs: ['signed-in person', 'project'],
		outputs: ['allowed or refused'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/checkCanOpenProject.ts'
	},
	{
		name: 'reserve-limit',
		job: 'Hold a capped amount and settle it',
		inputs: ['configured limit', 'amount'],
		outputs: ['held or refused', 'settlement'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/reserveLimit.ts'
	},
	{
		name: 'send-command',
		job: 'Send a command once and classify the reply',
		inputs: ['send'],
		outputs: ['reply, rejected or lost'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/sendCommand.ts'
	},
	{
		name: 'confirm-receipt',
		job: 'Accept only a listed outcome proved by a receipt',
		inputs: ['receipt', 'match'],
		outputs: ['outcome or unconfirmed'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/confirmReceipt.ts'
	},
	{
		name: 'respond',
		job: 'Reply with private JSON and mapped refusals',
		inputs: ['body or reason'],
		outputs: ['Response'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/respond.ts'
	},
	{
		name: 'plan-waves',
		job: 'Order items so each comes after what it needs',
		inputs: ['items'],
		outputs: ['waves or reason'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/planWaves.ts'
	},
	{
		name: 'choose-kept',
		job: 'After a stop, choose what is kept and what runs again',
		inputs: ['items', 'records', 'check'],
		outputs: ['kept, run again, recheck'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/chooseKept.ts'
	},
	{
		name: 'run-waves',
		job: 'Run items wave by wave, a limited number at once',
		inputs: ['waves', 'run', 'save', 'slots'],
		outputs: ['results, not started, why it stopped'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/runWaves.ts'
	},
	{
		name: 'choose-blamed',
		job: 'Choose the items that go back, and why',
		inputs: ['results', 'findings', 'round', 'items'],
		outputs: ['done, again or stop'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/chooseBlamed.ts'
	},
	{
		name: 'read-hub',
		job: 'GET a Hub address on the same origin without following redirects',
		inputs: ['address', 'send', 'signal'],
		outputs: ['data or refused status'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/readHub.ts'
	},
	{
		name: 'remember-on-device',
		job: 'Read and write one stored value without ever throwing',
		inputs: ['store', 'key', 'value'],
		outputs: ['value or null', 'stored or not'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/rememberOnDevice.ts'
	},
	{
		name: 'time-line',
		job: 'Say in one line where the time of a run went',
		inputs: ['spans', 'units', 'total'],
		outputs: ['timing line'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/timeLine.ts'
	},
	{
		name: 'publish-to-git',
		job: 'Push one exact commit to one ref and prove the remote has it',
		inputs: ['git', 'ref', 'remote', 'expected commit'],
		outputs: ['ref, destination and commit, or refusal'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/publishToGit.ts'
	},
	{
		name: 'commit-files',
		job: 'Commit exact bytes on a parent, leaving the checkout and refs alone',
		inputs: ['git', 'parent', 'files', 'message'],
		outputs: ['commit and tree'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/commitFiles.ts'
	},
	{
		name: 'render-sheet',
		job: 'Picture one HTML sheet offline, at each asked size',
		inputs: ['launch', 'html', 'shots'],
		outputs: ['pictures, with scroll width or elements when asked'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/renderSheet.ts'
	},
	{
		name: 'check-approval',
		job: 'Check an approval',
		inputs: ['approved file', 'committed approval record'],
		outputs: ['approved, or missing or changed'],
		file: 'packages/factory-runtime/src/workflows/factory-line/modules/checkApproval.ts'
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
