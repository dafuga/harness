// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt } from './factoryRun.types';

export interface FactoryResumeHashes {
	planSha256?: string;
	planCommit?: string;
	codeSha256?: string;
}

export interface FactoryLimitResumeState {
	version: 1;
	name: string;
	flow: string;
	stoppedAt: string;
	errorCode: string;
	resumeReason?: string;
	oldCommit?: string;
	needsFreshModuleTests?: boolean;
	hashes?: FactoryResumeHashes;
	receipts: FactoryRunStepReceipt[];
	bag: FactoryJsonRecord;
}
