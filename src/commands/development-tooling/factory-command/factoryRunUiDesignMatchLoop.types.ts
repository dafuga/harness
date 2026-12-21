import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type { ReferenceCropsManifest } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import type {
	DesignMatchCandidateRenderer,
	DesignMatchLoopConfig
} from './factoryRunUiDesignDiff.types';
import type { TrackerNoteWriter } from './factoryRunUiDesignMatchStore.types';
import type { LocalWarmBrowserSession } from './factoryRunUiWarmPool';

export type RerunCodePartFn = (
	lockedRung?: FactoryAiLadderRung
) => Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }>;

export interface RunDesignMatchLoopParams {
	root: string;
	outDir: string;
	mock: boolean;
	bag: FactoryJsonRecord;
	initialReceipt: FactoryRunStepReceipt;
	defaultModel: string;
	defaultEffort?: string;
	rerunCodePart: RerunCodePartFn;
	renderer?: DesignMatchCandidateRenderer;
	trackerWriter?: TrackerNoteWriter;
}

export interface PartLoopEnv {
	params: RunDesignMatchLoopParams;
	cfg: DesignMatchLoopConfig;
	planDir: string;
	manifest: ReferenceCropsManifest;
	lockedRung: FactoryAiLadderRung;
	item?: string;
	noteWriter?: TrackerNoteWriter;
	fallbackBrowser: LocalWarmBrowserSession;
}
