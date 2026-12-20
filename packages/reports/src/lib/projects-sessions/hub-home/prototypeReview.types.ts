import type { DesignImage } from '../../../../../desktop/src/models/planning-collaboration/DesignVersion.types';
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
	authorName?: string | null;
	text: string;
};
export type Review = {
	images: DesignImage[];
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
};
export type ReviewReader = (selection: Selection) => Promise<Review>;
