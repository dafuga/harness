// @harness-uid u_kw7hf3onif
import type { FactoryRowOutcome, FactoryScriptedDeps } from './factoryBuild.types';
import type { replayDeps } from './factoryBuildDeps';

export type ReplayRun = {
	scenario: ReturnType<typeof replayDeps>['scenario'];
	record: FactoryScriptedDeps;
	outcome: FactoryRowOutcome;
};
