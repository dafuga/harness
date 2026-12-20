export type RedrawCase = {
	kind: string;
	failDevice: 'tablet' | 'phone';
	cleanAfter: number;
	revisedHtml: string;
	secondRevisedHtml?: string;
	status: string;
	redraws: number;
	reviews: number;
};
