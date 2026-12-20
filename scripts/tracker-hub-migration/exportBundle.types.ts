export interface TrackerHubBundleChunk {
	file: string;
	table: string;
	count: number;
	bytes: number;
	sha256: string;
	firstSeq?: number;
	lastSeq?: number;
}

export interface TrackerHubTableCounts {
	ops: number;
	items: number;
	item_notes: number;
	meta: number;
	exportedMeta: number;
	optionalTables: Record<string, number>;
}

export interface TrackerHubBundleManifest {
	format: 'harness-tracker-hub-bundle';
	version: 1;
	exportedAt: string;
	sourceDb: string;
	dbId: string;
	createdAt: number;
	maxSeq: number;
	chunkSize: number;
	excludedMetaKeys: string[];
	counts: TrackerHubTableCounts;
	chunks: TrackerHubBundleChunk[];
}

export interface ExportTrackerHubOptions {
	sourceDbPath: string;
	outputDir: string;
	chunkSize?: number;
	includeSpokeCursors?: boolean;
	now?: () => Date;
}

export interface ExportTrackerHubResult {
	outputDir: string;
	manifestPath: string;
	manifest: TrackerHubBundleManifest;
	totalBytes: number;
}

export interface ImportTrackerHubVerification {
	ok: boolean;
	dbIdMatch: boolean;
	maxSeqMatch: boolean;
	opsMatch: boolean;
	itemsMatch: boolean;
	itemNotesMatch: boolean;
	expected: {
		dbId: string;
		maxSeq: number;
		ops: number;
		items: number;
		item_notes: number;
	};
	actual: {
		dbId: string;
		maxSeq: number;
		ops: number;
		items: number;
		item_notes: number;
	};
}

export interface ImportTrackerHubResult {
	targetDbPath: string;
	manifest: TrackerHubBundleManifest;
	importedOps: number;
	importedMeta: number;
	verification: ImportTrackerHubVerification;
}

export interface UploadTrackerHubOptions {
	url: string;
	token: string;
	maxBatchOps?: number;
	maxBatchBytes?: number;
	fetchImpl?: typeof fetch;
}

export interface UploadTrackerHubResult {
	url: string;
	manifest: TrackerHubBundleManifest;
	uploadedMeta: number;
	uploadedOps: number;
	batches: number;
	durationMs: number;
	verification: ImportTrackerHubVerification;
}

export interface RawOpRow {
	seq: number;
	op_id: string;
	item_id: string;
	fields: string;
	hlc: string;
	node: string;
	received_at: number | null;
	actor?: string | null;
}
