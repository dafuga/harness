import type { DesignImage } from '../../../../../desktop/src/models/planning-collaboration/DesignVersion.types';
export type Selection = {
	projectId: string;
	branch: string;
	commit: string;
	version: string;
	part: string;
};
export type ReviewMessage = {
	threadId: string;
	id: string;
	authorName?: string | null;
	text: string;
	at?: string;
};
export type Review = {
	images: DesignImage[];
	html?: string;
	messages: ReviewMessage[];
	consumers: string[];
	image: (image: DesignImage) => Promise<string>;
	comment?: (text: string, requestId: string, threadId?: string) => Promise<'shared' | 'pending'>;
};
export type ReviewReader = (selection: Selection) => Promise<Review>;
export type PrototypeImportSummary = {
	project: string;
	name: string;
	revision: string;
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
