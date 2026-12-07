// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { renderedCheck } from './designReferenceRender';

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
	sourceCss?: string;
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

export interface SplitDrawContext {
	size: ArtboardSize;
	allowedTokens: string[];
	themeTokensCss?: string;
	images: Buffer[];
	compose: <T extends { title: string; html: string }>(made: T) => T;
	compare?: Parameters<typeof renderedCheck>[2]['compare'];
}
