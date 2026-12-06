// @harness-uid u_kw7hf3onif
export type DesignSectionKind =
	| 'header'
	| 'actions'
	| 'main'
	| 'list'
	| 'detail'
	| 'status'
	| 'dialog'
	| 'other';

export interface DesignSectionSpec {
	id: string;
	title: string;
	kind: DesignSectionKind;
	spec: string;
	sourceHtml?: string;
}

export interface ArtboardOutline {
	title: string;
	pageClass: string;
	sharedCss: string;
	sections: DesignSectionSpec[];
}

export interface SectionDrawResult {
	id: string;
	css: string;
	html: string;
}

export interface ExtractedDesignDoc {
	pageClass: string;
	sharedCss: string;
	sections: DesignSectionSpec[];
}
