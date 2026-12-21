// @harness-uid u_54bim7cidh
import type { FactoryModuleEntry } from './factoryModules.types';

/** The shared factory modules. Look here before building a step. */
const modules: readonly FactoryModuleEntry[] = [
	{
		name: 'require-owner-web-or-projects-app',
		job: 'Allow only the owner, on the web or in the app with projects access',
		inputs: ['session', 'ownerId'],
		outputs: ['OwnerDecision'],
		file: 'packages/factory-runtime/src/modules/requireOwnerWebOrProjectsApp.ts',
		factories: [
			'ComputersServerFactory',
			'PrototypesServerFactory',
			'QuotaServerFactory',
			'SchedulesServerFactory',
			'SearchServerFactory'
		]
	},
	{
		name: 'require-owner-projects-session',
		job: 'Allow only the owner with projects access',
		inputs: ['session', 'ownerId'],
		outputs: ['OwnerDecision'],
		file: 'packages/factory-runtime/src/modules/requireOwnerProjectsSession.ts',
		factories: ['MessagesServerFactory', 'PlansServerFactory']
	},
	{
		name: 'require-owner-browser',
		job: 'Allow only the owner in a web browser',
		inputs: ['session', 'ownerId'],
		outputs: ['OwnerDecision'],
		file: 'packages/factory-runtime/src/modules/requireOwnerBrowser.ts',
		factories: ['ChatServerFactory', 'NotificationsServerFactory']
	},
	{
		name: 'read-hub-json',
		job: 'Fetch a Hub endpoint and check the reply shape',
		inputs: ['path', 'parse', 'unavailable'],
		outputs: ['parsed reply'],
		file: 'packages/factory-runtime/src/modules/readHubJson.ts',
		factories: ['BuildStatusFactory', 'PartsHistoryFactory', 'PlatformsFactory']
	},
	{
		name: 'check-factory-references',
		job: 'Check the factories a design or plan references',
		inputs: ['design or plan'],
		outputs: ['findings'],
		file: 'src/commands/development-tooling/factory-command/factoryReferenceScope.ts',
		factories: ['FactoryBuildFactory', 'FactoryPlanFactory', 'UIBuildFactory', 'UIPlanFactory']
	},
	{
		name: 'call-model-under-cap',
		job: 'Call a model for one step within a spend cap',
		inputs: ['prompt', 'schema', 'cap'],
		outputs: ['model reply'],
		file: 'src/commands/development-tooling/factory-command/factoryRunModel.ts',
		factories: ['UIBuildFactory', 'UIPlanFactory']
	},
	{
		name: 'draw-artboard',
		job: 'Draw one artboard inside the shared Hub shell',
		inputs: ['page', 'screen size'],
		outputs: ['artboard'],
		file: 'src/commands/development-tooling/build-command/designSelfCheckShell.ts',
		factories: ['UIDesignFactory']
	},
	{
		name: 'publish-to-git',
		job: 'Commit and push produced files',
		inputs: ['root', 'branch', 'files'],
		outputs: ['ref'],
		file: 'src/commands/development-tooling/factory-command/factoryRunAdapterRegistry.ts',
		factories: ['UIDesignFactory', 'UIPlanFactory']
	},
	{
		name: 'read-approved-file',
		job: 'Read a plan or design only while its approval matches',
		inputs: ['name', 'root'],
		outputs: ['approved content'],
		file: 'src/commands/development-tooling/factory-command/factoryPlanApproval.ts',
		factories: ['FactoryBuildFactory', 'FactoryPlanFactory']
	}
];

export function listFactoryModules(): readonly FactoryModuleEntry[] {
	return modules;
}

export function findFactoryModule(name: string): FactoryModuleEntry | undefined {
	return modules.find((entry) => entry.name === name);
}
