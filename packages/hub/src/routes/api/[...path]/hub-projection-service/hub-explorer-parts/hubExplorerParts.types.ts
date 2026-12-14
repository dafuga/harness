// @harness-uid u_exploredata0
import type { ExplorerGalleryItem } from '../../../../../../../reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery.types';
import type { Verification } from '../../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type {
	ExplorerBuildPart,
	ExplorerFactoryDetail,
	ExplorerFactorySource,
	ExplorerFactoryStep,
	ExplorerFactorySummary,
	ExplorerInventory
} from './hubExplorerFactory.types';

export type {
	ExplorerBuildPart,
	ExplorerFactoryDetail,
	ExplorerFactorySource,
	ExplorerFactoryStep,
	ExplorerFactorySummary,
	ExplorerInventory
};

export type ExplorerPartKind = 'pages' | 'components' | 'factories';

export interface ExplorerContractField {
	name: string;
	type: string;
	required: boolean | null;
	description: string | null;
}

export interface ExplorerStateRef {
	scenarioId: string;
	id: string;
	title: string;
	coverage: string;
}

export interface ExplorerDeclaredTest {
	scenarioId: string;
	testId: string;
	kind: string;
	runner: string;
	target: string | null;
}

export interface ExplorerDesignImage {
	version: string;
	state: string;
	viewport: string;
	sha256: string;
	bytes: number;
}

export interface ExplorerRecordedPreview {
	scenario: string;
	state: string;
	viewport: string;
	thumbUrl?: string;
	fullUrl?: string;
	sha256?: string;
	receiptSha256?: string;
	runId?: string;
	commit?: string;
}

export interface ExplorerPlanSheet {
	path: string;
	goal: string;
	lifecycle: string;
	versions: {
		version: string;
		createdAt: string;
		generator: string;
		approvalCurrent: boolean;
		images: ExplorerDesignImage[];
	}[];
}

export interface ExplorerOverview {
	schema: 1;
	projectId: string;
	projectName?: string;
	commit: string;
	status: 'ready' | 'empty';
	counts: {
		pages: number;
		components: number;
		factories: number;
		changed: number;
		planned: number;
		withPlan: number;
	};
	changedParts: {
		id: string;
		title: string;
		kind: string;
		category: string;
		preview?: ExplorerRecordedPreview | null;
	}[];
}

interface ExplorerItemBase {
	id: string;
	title: string;
	summary: string;
	projectName?: string;
	changed: boolean;
	planned: boolean;
	hasPlan: boolean;
	lifecycle: string | null;
	verification: Verification;
	verificationNote: string;
	latestVersion: string | null;
	approvedVersion: string | null;
}

export interface ExplorerPageSummary extends ExplorerItemBase {
	/** Route derived from the unit's owned +page.svelte path; null when it owns none. */
	route: string | null;
	preview?: ExplorerRecordedPreview | null;
}

export interface ExplorerPageDetail extends ExplorerPageSummary {
	composition: { level: string; uses: string[] } | null;
	componentsUsed: { id: string; title: string; category: string; via: string }[];
	contract: {
		inputs: ExplorerContractField[];
		outputs: ExplorerContractField[];
		errors: ExplorerContractField[];
	};
	states: ExplorerStateRef[];
	previews: { design: ExplorerDesignImage[]; recorded: ExplorerRecordedPreview | null };
	gallery?: ExplorerGalleryItem[];
	plan: ExplorerPlanSheet | null;
	factoryCallouts: { factory: string; stepUnitId: string; via: string }[];
	declaredTests: ExplorerDeclaredTest[];
}

export interface ExplorerComponentSummary extends ExplorerItemBase {
	preview: ExplorerRecordedPreview | null;
}

export interface ExplorerComponentDetail extends ExplorerComponentSummary {
	responsibility: string;
	inputs: ExplorerContractField[];
	outputs: ExplorerContractField[];
	errors: ExplorerContractField[];
	states: ExplorerStateRef[];
	usage: {
		id: string;
		title: string;
		category: string | null;
		direction: 'uses' | 'used-by';
		via: string;
	}[];
	screenshots: { design: ExplorerDesignImage[]; recorded: ExplorerRecordedPreview | null };
	gallery?: ExplorerGalleryItem[];
	factories: { name: string; stepUnitIds: string[]; firstWriter: string | null }[];
	declaredTests: ExplorerDeclaredTest[];
}

export interface ExplorerPartsData {
	schema: 1;
	projectId: string;
	projectName?: string;
	commit: string;
	overview: ExplorerOverview;
	pages: ExplorerPageSummary[];
	components: ExplorerComponentSummary[];
	factories: ExplorerFactorySummary[];
	details: {
		pages: ExplorerPageDetail[];
		components: ExplorerComponentDetail[];
		factories: ExplorerFactoryDetail[];
	};
}

export type ExplorerPartDetail =
	| ExplorerPageDetail
	| ExplorerComponentDetail
	| ExplorerFactoryDetail;
