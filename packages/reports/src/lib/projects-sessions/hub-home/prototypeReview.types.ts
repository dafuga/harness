import type { DesignImage } from '../../../../../desktop/src/models/planning-collaboration/DesignVersion.types';
import type { PrototypesFactory } from './PrototypesFactory';
import type { Region } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
export type ReviewTarget = {
	imageSha256: string;
	state: string;
	viewport: string;
	region: Region;
};
export type Selection = {
	projectId: string;
	branch: string;
	commit: string;
	version: string;
	part: string;
};
export type ReviewMessage = {
	threadId: string;
	target?: ReviewTarget | null;
	id: string;
	revision?: string;
	authorName?: string | null;
	text: string;
	at?: string;
};
export type CompareCommentTarget = {
	version: string;
	page: string;
	part?: string;
};
export type Review = {
	images: DesignImage[];
	html?: string;
	revision?: string;
	latestRevision?: string;
	latest?: boolean;
	canTarget?: boolean;
	messages: ReviewMessage[];
	consumers: string[];
	image: (image: DesignImage) => Promise<string>;
	comment?: (
		text: string,
		requestId: string,
		threadId?: string,
		target?: ReviewTarget
	) => Promise<'shared' | 'pending'>;
	sendToSession?: (
		text: string,
		requestId: string,
		compare: CompareCommentTarget
	) => Promise<'shared'>;
};
export type ReviewReader = (selection: Selection) => Promise<Review>;
export type PrototypeImportSummary = {
	project: string;
	name: string;
	revision: string;
};
export type PrototypeImportRevisionEntry = {
	revision: string;
	name: string;
	importedAt: string | null;
	bytes?: number;
	latest: boolean;
	commentCount: number;
};
export type PrototypeImportHistory = {
	project: string;
	name: string;
	latestRevision: string;
	revisions: PrototypeImportRevisionEntry[];
};
export type MergedProject = {
	id: string;
	name: string;
	isBase: boolean;
	imported?: PrototypeImportSummary;
};
export type ActivePrototypeModal = {
	selection: Selection;
	read: ReviewReader;
	ok: () => boolean;
};
export type PrototypeRequest = (input: {
	method: 'GET' | 'POST';
	project?: string;
	body?: string;
}) => Promise<unknown>;
export type PrototypeRevisionRequest = (input: {
	method: 'GET' | 'POST';
	project?: string;
	revision?: string;
	history?: boolean;
	body?: string;
}) => Promise<unknown>;

/** The revision reads PrototypeHistory needs from the prototypes factory. */
export type PrototypeRevisionReader = Pick<
	PrototypesFactory,
	'listImportRevisions' | 'readImportRevision'
>;
