// @harness-uid u_kw7hf3onif
import type { FactorySharedCatalogEntry } from './factoryPlanShared.types';

const REVIEW = 'src/services/planning-collaboration/factory-review-service';
const DESIGN = 'src/commands/planning-collaboration/design-command';

/** Shared modules every factory can reuse, with where the code lives today. */
export const FACTORY_SHARED_CATALOG: FactorySharedCatalogEntry[] = [
	{
		id: 'factory-line-runner',
		name: 'FactoryLineRunner',
		does: 'Runs the steps in order with guards and step receipts',
		status: 'exists',
		where: 'packages/factory-runtime/src/workflows/factory-line/FactoryLineRunner.ts',
		wholeFactory: true
	},
	{
		id: 'model-call',
		name: 'structuredDesignCall',
		does: 'One structured model call with a budget cap and timeout',
		status: 'exists',
		where: 'src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall.ts',
		actions: ['model-call:'],
		aiSteps: true
	},
	{
		id: 'spec-check',
		name: 'validateFactorySpec',
		does: 'Checks factory.json against the factory spec schema',
		status: 'exists',
		where: 'packages/factory-runtime/src/validators/factory-spec/FactorySpecValidator.ts',
		stepInput: 'factory-spec-schema'
	},
	{
		id: 'commit-and-ask',
		name: 'commitAndAsk',
		does: 'Commits only the named files and asks Chief of Staff to review that commit',
		status: 'exists',
		where: `${REVIEW}/commitAndAsk.ts`,
		actions: ['git:', 'tracker:comment']
	},
	{
		id: 'record-approval',
		name: 'recordApproval',
		does: 'Records an approval pinned to one commit and checks it later',
		status: 'exists',
		where: `${REVIEW}/recordApproval.ts`,
		stepIdPattern: /approv/
	},
	{
		id: 'mock-model',
		name: 'Mock model',
		does: 'Scripted fake model so --mock runs make 0 paid calls',
		status: 'move',
		where: `${DESIGN}/factoryDesignMock.ts`,
		aiSteps: true
	},
	{
		id: 'tracker-item',
		name: 'trackerItem',
		does: 'Reads a tracker item with its answer and notes',
		status: 'move',
		where: 'src/commands/development-tooling/build-command/buildTracker.ts',
		actions: ['tracker:read']
	},
	{
		id: 'sheet-renderer',
		name: 'Sheet renderer',
		does: 'Renders a review sheet to phone and desktop PNGs offline',
		status: 'move',
		where: `${DESIGN}/factoryDesignSheet.ts`,
		actions: ['render:']
	},
	{
		id: 'brief-reader',
		name: 'readFactoryBrief',
		does: 'Reads and checks a 5 to 15 line brief',
		status: 'move',
		where: `${DESIGN}/factoryDesignBrief.ts`,
		actions: ['fs:read-brief']
	},
	{
		id: 'run-log',
		name: 'recordFactoryRun',
		does: 'Appends cost, time and status per step to runs.jsonl for the optimizer',
		status: 'move',
		where: 'src/commands/development-tooling/factory-command/recordFactoryRun.ts',
		wholeFactory: true
	},
	{
		id: 'output-folder',
		name: 'Output folder writer',
		does: "Writes files only inside the factory's own folder",
		status: 'new',
		where: null,
		actions: ['fs:write']
	}
];
