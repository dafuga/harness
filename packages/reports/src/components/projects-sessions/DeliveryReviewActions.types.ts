export type DeliveryReviewActionsProps = {
	busy: boolean;
	votes: Map<number, boolean>;
	feedback: string | null;
	onapprove: () => void;
	onsubmit: (answer: string, screenshot?: string) => void;
};
