// @harness-uid u_kw7hf3onif
export interface SheetFinding {
	category: 'duplicate-crop' | 'part-type' | 'design-rule';
	parts: string[];
	reason: string;
}

export interface PartsSheetReview {
	passed: boolean;
	findings: SheetFinding[];
}

export interface PlanForSheet {
	main: { name: string; description: string; image: string }[];
	shared: {
		name: string;
		description: string;
		usedBy?: string[];
		decision?: string;
		designMatch: string | null;
		image: string;
	}[];
	layout?: { name: string; description: string; decision?: string; image: string }[];
}

export interface WrapperPlan {
	main: { name?: string; image?: string }[];
	shared: { name?: string; image?: string; usedBy?: string[]; designMatch?: string | null }[];
}
