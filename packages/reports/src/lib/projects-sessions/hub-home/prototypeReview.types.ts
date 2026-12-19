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
};
export type Review = {
	images: DesignImage[];
	messages: ReviewMessage[];
	consumers: string[];
	image: (image: DesignImage) => Promise<string>;
	comment?: (text: string, requestId: string, threadId?: string) => Promise<'shared' | 'pending'>;
};
export type ReviewReader = (selection: Selection) => Promise<Review>;
