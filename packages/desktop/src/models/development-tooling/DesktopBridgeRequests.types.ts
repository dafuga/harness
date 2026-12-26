import type { ProjectContext } from '../projects-sessions/ProjectContext.types';
import type { Category, ContractField, ProviderId, Region, RunMode } from './Desktop.types';
import type { DeploymentEnvironment } from './Deployment.types';

export interface DesignCanvasRequest extends ProjectContext {
	/** The canvas to read; the first one when null. */
	canvas: string | null;
}

export interface RevisionQuery extends ProjectContext {
	branch: string | null;
	commit: string | null;
}

export interface EntityQuery extends ProjectContext {
	entityId: string;
	commit: string;
}

export interface SourceQuery extends EntityQuery {
	path: string;
}

export interface SourceFile {
	path: string;
	text: string;
}

export interface ImageQuery extends EntityQuery {
	version: string;
	sha256: string;
}

/** What a new plan is proposed to take, give and refuse; states and viewports are not proposed. */
export interface ProposedContract {
	inputs: ContractField[];
	outputs: ContractField[];
	errors: string[];
}

export interface PlanDraft extends ProjectContext {
	category: Category;
	title: string;
	goal: string;
	/** A contract that was checked before it came here; without one the plan starts with none. */
	contract?: ProposedContract;
}

export interface ThreadDraft extends ProjectContext {
	entityId: string;
	version: string | null;
	imageSha256: string | null;
	state: string | null;
	viewport: string | null;
	region: Region | null;
	/** Checked against the option holding the image when given; derived from it otherwise. */
	option?: string;
}

export interface ThreadQuery extends EntityQuery {
	threadId: string;
}

/** An approval names the exact images and contract it binds; nothing is filled in for it. */
export interface ApprovalDraft extends ProjectContext {
	entityId: string;
	version: string;
	imageHashes: string[];
	contractHash: string;
	/** The one design option approved, required when the version has options. */
	option?: string;
}

export interface RunRequest extends ProjectContext {
	environment?: DeploymentEnvironment;
	mode: RunMode;
	provider: ProviderId;
	/** An identifier the provider itself listed. It is never replaced by another. */
	model: string;
	effort: string | null;
	entityId: string;
	threadId: string;
	text: string;
	/** Change only: the approved design the code request implements, stated in full. */
	approval: Omit<ApprovalDraft, 'entityId'> | null;
	/** Plan only: separately generated design options of a visual unit, 1 to 10; 3 if left out. */
	designOptions?: number;
}

/** A request for something new. The agent proposes what it is, and a plan is made of that. */
export interface ProjectRunRequest extends ProjectContext {
	intent: 'create';
	/** Always stated: something new is never added to whichever project happens to be open. */
	projectId: string;
	/** The catalog the request was made in: a hint for the agent, never a decision. */
	category: Category;
	/** A Change implements the approved design of an entity that exists; this is a Plan. */
	mode: 'plan';
	provider: ProviderId;
	/** An identifier the provider itself listed. It is never replaced by another. */
	model: string;
	effort: string | null;
	text: string;
	/** Separately generated design options when the plan is visual, 1 to 10; 3 if left out. */
	designOptions?: number;
}

/** Shared request shape for imported prototype revisions. */
export type NativePrototypeRequest = (input: {
	method: 'GET' | 'POST';
	project?: string;
	revision?: string;
	history?: boolean;
	body?: string;
}) => Promise<unknown>;

/** Shared request shape for scoped project previews. */
export type NativeProjectPreviewRequest = (input: {
	method: 'GET' | 'POST';
	path: string;
	body?: string;
}) => Promise<{ status: number; data: unknown }>;
