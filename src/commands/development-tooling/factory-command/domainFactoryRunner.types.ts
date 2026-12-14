export interface DomainFactoryStage {
	stage: 'design' | 'approve-design' | 'plan' | 'approve-plan' | 'build';
	argv: string[];
}

export interface DomainFactoryRunResult {
	domain: string;
	factory: string;
	steps: { stage: DomainFactoryStage['stage']; status: string; commit?: string }[];
	planPngs: { desktop: string; phone: string } | null;
}

export interface DomainFactoryRunOptions {
	root: string;
	item?: string;
	execute?: boolean;
	/** Injectable process runner for tests; defaults to bun with META_API_KEY removed. */
	exec?: (argv: string[], env: Record<string, string>) => Promise<string>;
	onProgress?: (line: string) => void;
}
