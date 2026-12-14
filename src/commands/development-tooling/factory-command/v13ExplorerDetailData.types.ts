export interface V13ContractRow {
	name: string;
	type: string;
	description: string;
}

export interface V13FactoryStepDetail {
	id: string;
	name: string;
	step: string;
	summary: string;
	kind: string | null;
	inputs: string[];
	outputs: string[];
	placement: string;
	request: string;
	apiRequest: string;
	mockMode: string | null;
	outsideActions: string[];
}

export interface V13FactoryDetailPart {
	id: string;
	name: string;
	title: string;
	summary: string;
	plainSummary: string;
	projectName: string;
	group: 'hub-operations' | 'build-pipeline';
	mode: string | null;
	stepCount: number;
	stepNames: string[];
	apiRequests: string[];
	mockModes: string[];
	consumerCount: number;
	approved: boolean;
	built: boolean;
	status: string;
	latestRunAt: string | null;
	stepUnitIds: string[];
	interface: { inputs: unknown[]; outputs: unknown[]; errors: unknown[] };
	steps: V13FactoryStepDetail[];
	consumers: Array<{ id: string; title: string; route?: string }>;
	tests: string[];
	preview: Record<string, unknown> | null;
	missingInSource: string[];
}
