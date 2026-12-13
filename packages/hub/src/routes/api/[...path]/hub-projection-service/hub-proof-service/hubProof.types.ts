// @harness-uid u_proofapi01
/** One pinned evidence read of a page or component: branch, commit, mode and target. */
export interface ProofQuery {
	branch: string;
	commit: string;
	mode: 'current' | 'commit';
	/** Page or component unit id, matched against the project catalog. Never a path. */
	targetId: string;
}

/** A proof artifact read: the catalog entry named by state, build, viewport and recorded hash. */
export interface ProofArtifactQuery extends ProofQuery {
	state: string;
	buildId: string;
	viewport: string;
	sha256: string;
	side?: 'before' | 'after';
}

/**
 * One actual Playwright capture that stands as proof for the target. Every field is copied
 * from the record that lists the capture; nothing here is synthesized. Mock (fixture
 * provenance), design and unusable captures never appear.
 */
export interface ExplorerProof {
	targetId: string;
	/** Catalog category of the target: a page or a component. */
	kind: 'pages' | 'components';
	state: string;
	viewport: string;
	/** Build that produced the pixels, as the capture itself names it. */
	buildId: string;
	/** Source revision the capture's server reported when the pixels were taken. */
	revision: string;
	/** Capture instant in UTC ISO form, normalized from the recorded timestamp. */
	capturedAt: string;
	/** SHA-256 of the stored bytes, as recorded; bytes are re-hashed before they are served. */
	sha256: string;
	mediaType: 'image/png';
	scenarioId: string;
	evidenceId: string;
	recordId: string;
	side: 'before' | 'after';
	standing: string;
	current: boolean;
	inheritedFrom: string | null;
	/** Focused pixels: usable proof of the focused run, never a full-verification verdict. */
	focused: boolean;
}

/** The proof catalog of one target at one pinned commit, with totals read from the catalog. */
export interface ExplorerProofCatalog {
	schema: 1;
	projectId: string;
	commit: string;
	branch: string;
	mode: 'current' | 'commit';
	target: { id: string; kind: 'pages' | 'components' };
	proofs: ExplorerProof[];
	totals: {
		/** Pages and components in the project catalog at this commit. */
		pages: number;
		components: number;
		/** Proof entries returned below, counted from that list. */
		proofs: number;
		states: number;
		viewports: number;
		current: number;
	};
}
