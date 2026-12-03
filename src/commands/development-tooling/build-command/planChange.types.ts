// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import type { ComponentManifest } from '../../../core/development-tooling/unitTypes';
import type { BuildKind } from './buildStages.types';
import type { CropRect } from './designCropCandidates.types';
import type { stageSession } from './designPlanProposal';
import type { SharedPart } from './settleSharedParts.types';

/** One input, output or error of a unit contract, as far as compatibility is judged. */
export type ContractItem = { name: string; type: string; required?: boolean; default?: unknown };
export type ContractField = 'inputs' | 'outputs' | 'errors';
export type ContractSides = Record<ContractField, ContractItem[]>;
/** One proposed change to a shared unit's contract. Only `add` and `add-value` can be compatible. */
export type ContractEdit = {
	op: 'add' | 'add-value' | 'remove' | 'rename' | 'change-default';
	field: ContractField;
	name: string;
	type?: string;
	required?: boolean;
	default?: unknown;
	to?: string;
	value?: string;
};
export type CompatibleForm = 'optional-prop' | 'optional-snippet' | 'variant-value';
/** How a model says a part relates to existing code; code turns it into a decision. */
export type PartFit = {
	part: string;
	unit: string;
	fits: boolean;
	form: 'unchanged' | CompatibleForm | 'incompatible';
	statement: string;
	edits: ContractEdit[];
	variant: string;
};
export type UnitUser = { unit: string; source: string; tests: string[] };
/** An existing unit a part of the page may already be built as. */
export type ExistingUnit = {
	id: string;
	title: string;
	names: string[];
	responsibility: string;
	source: string;
	contract: string;
	tests: string[];
	/** True when some other page or unit outside this page also uses it. */
	shared: boolean;
	/** True for a component only this page uses directly. */
	owned: boolean;
	users: UnitUser[];
	sides: ContractSides;
};
export type ChangeBasis = {
	operation: 'change';
	/** The registered unit of the page, or null when only its design existed before. */
	target: string | null;
	/** The revision of the earlier approved design, or null when none is recorded. */
	previous: string | null;
	change: string | null;
};
export type ChangeContext = {
	basis: ChangeBasis;
	target: ExistingUnit | null;
	units: ExistingUnit[];
	/** Names of design library sheets whose drawing differs from the earlier design. */
	changedSheets: string[];
};
export type ChangeAction = 'keep' | 'adapt' | 'new' | 'replace';
/** How many rows took each decision, and how many shared units are adapted. */
export type ChangeCounts = Record<ChangeAction, number> & { sharedAdapt: number };
/** What code measured about one part: its crop changed, its library sheet was redrawn, or either or the library comparison asks for a judgement. */
export type PartChange = { changed: boolean; sheetChanged: boolean; judged: boolean };
/** One part of the planned page with its decision. A `gone` row is a unit the new design no longer shows. */
export type ChangeRow = {
	part: string;
	group: 'page' | 'section' | 'shared' | 'gone';
	action: ChangeAction;
	unit: string | null;
	source: string | null;
	contract: string | null;
	/** The unit's existing tests, which still run whatever the decision. */
	tests: string[];
	image: string | null;
	/** True when the part's crop holds a changed region of the design. */
	changed: boolean;
	/** True when the design library sheet this shared part matches was redrawn. */
	sheetChanged?: boolean;
	shared: boolean;
	reason: string;
	users?: UnitUser[];
	compatibility?: {
		form: CompatibleForm;
		statement: string;
		edits: ContractEdit[];
		before: ContractSides;
		after: ContractSides;
	};
	/** The shared unit a new variant stands beside, and the variant's proposed name. */
	variantOf?: string;
	variant?: string;
};
export type ChangePlan = {
	mode: 'change';
	basis: ChangeBasis;
	/** Regions of the primary artboard that differ from the earlier approved design. */
	regions: CropRect[];
	rows: ChangeRow[];
};
/** A planned part before its decision: its name, kind, final crop and library facts. */
export type PlannedPart = {
	name: string;
	description: string;
	group: 'page' | 'section' | 'shared';
	image: string;
	rect: CropRect;
	/** For shared parts: the model's comparison with the design library. */
	decision?: 'reuse' | 'adapt' | 'new';
	library?: string;
};
/** A part with the existing unit it was linked to and the model's answer about it. */
export type FittedPart = { part: PlannedPart; unit: ExistingUnit | null; fit: PartFit | null };
/** What code measured before any decision: existing code and the changed regions of the design. */
export type ChangeFacts = { context: ChangeContext; regions: CropRect[] };
/** The squares of two pictures in which a pixel differs, as square coordinates. */
export type DifferingCells = { width: number; height: number; changed: [number, number][] };
export type DesignSheet = { name: string; path: string; blob: string };
/** The saved approved design, as far as a change plan reads it. */
export type SavedDesign = { manifest: string; library: DesignSheet[] };
/** The unit registry of the planned revision, read once. */
export type UnitRegistry = {
	tree: CommitTreeAdapter;
	files: Set<string>;
	active: ComponentManifest[];
	target: ComponentManifest | undefined;
	/** The page's standard route test, when the planned revision has one. */
	routeTest: string | undefined;
	/** Units the page reaches through its dependencies. */
	below: Set<string>;
	/** Library components of the whole repository. */
	library: Set<string>;
};
export type ChangeRequest = {
	root: string;
	name: string;
	kind: BuildKind;
	design: SavedDesign & { artboards: { path: string }[] };
	page: Page;
	session: ReturnType<typeof stageSession>;
	/** The picture of the new primary artboard. */
	board: Buffer;
	/** The final crop of the page and of every part, in table order. */
	pictures: { name: string; file: string; x: number; y: number; width: number; height: number }[];
	listed: readonly [{ description: string }[], SharedPart[]];
};
