// @harness-uid u_kw7hf3onif
export type SizeVariant = {
	size: string;
	width: number;
	height: number;
	elementId: string;
	usedBy: string[];
};

export type StyleVariant = {
	style: string;
	label?: string;
	elementId: string;
	usedBy: string[];
};

export type SharedPart = {
	name: string;
	description: string;
	usedBy: string[];
	decision: 'reuse' | 'adapt' | 'new' | 'reuse-planned';
	library: string;
	plannedBy?: string;
	sizeVariants?: SizeVariant[];
	styleVariants?: StyleVariant[];
};
