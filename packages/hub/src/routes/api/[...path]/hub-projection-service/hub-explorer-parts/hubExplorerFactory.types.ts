import type {
	ComponentManifest,
	ScenarioManifest
} from '../../../../../../../../src/core/unitTypes';
import type { CatalogEntity } from '../../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { PlanRecord } from '../../../../../../../desktop/src/models/planning-collaboration/PlanningPort.types';
import type { ExplorerDeclaredTest, ExplorerRecordedPreview } from './hubExplorerParts.types';

export interface ExplorerFactoryStep {
	id: string;
	name?: string | null;
	summary: string;
	kind: string;
	inputs: string[];
	outputs: string[];
	placement: string | null;
	mockMode: string | null;
	apiRequest: string | null;
}

export interface ExplorerFactorySummary {
	id: string;
	name: string;
	title?: string;
	summary: string;
	plainSummary?: string;
	group?: 'hub-operations' | 'build-pipeline';
	projectName?: string;
	preview?: ExplorerRecordedPreview | null;
	mode?: 'mock' | 'live' | null;
	stepCount: number;
	stepNames?: string[];
	apiRequests: string[];
	mockModes: string[];
	consumerCount: number;
	approved: boolean;
	built: boolean;
	status: string | null;
}

export interface ExplorerFactoryDetail extends ExplorerFactorySummary {
	steps: ExplorerFactoryStep[];
	interface: {
		inputs: { name: string; type: string }[];
		outputs: { name: string; type: string }[];
		errors: string[];
	};
	stepUnitIds: string[];
	consumers: { unitId: string; title: string; kind: string }[];
	tests: ExplorerDeclaredTest[];
	lastRun: {
		status: string | null;
		steps: { id: string; passed: boolean | null }[];
	} | null;
}

export interface ExplorerBuildPart {
	unitId: string;
	status: string | null;
	owners: string[];
	firstWriter: string | null;
}

export interface ExplorerFactorySource {
	name: string;
	summary: string;
	approved: boolean;
	mode?: 'mock' | 'live' | null;
	steps: ExplorerFactoryStep[];
	interfaceInputs: { name: string; type: string }[];
	interfaceOutputs: { name: string; type: string }[];
	interfaceErrors: string[];
	lastRun: ExplorerFactoryDetail['lastRun'];
}

export interface ExplorerInventory {
	units: ComponentManifest[];
	items: CatalogEntity[];
	listed: CatalogEntity[];
	records: PlanRecord[];
	scenarios: ScenarioManifest[];
	factories: ExplorerFactorySource[];
	parts: ExplorerBuildPart[];
}
