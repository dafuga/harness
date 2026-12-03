// @harness-uid u_2sbwtyzrpc
export interface SelectorElement {
	tag: string;
	attrs: Record<string, string>;
}

export interface AttrTest {
	name: string;
	op?: string;
	value?: string;
}

export interface Compound {
	tag?: string;
	ids: string[];
	classes: string[];
	attrs: AttrTest[];
}

export interface Step {
	combinator: ' ' | '>';
	compound: Compound;
}
