export type CodeItemKind =
	| 'Types'
	| 'Functions'
	| 'APIs'
	| 'Configs'
	| 'Services'
	| 'Models'
	| 'Dependencies'
	| 'Translations'
	| 'Styles'
	| 'Layouts'
	| 'Shells';

export type CodeFilterType = 'All' | CodeItemKind;

export interface ProjectCodeItem {
	id: string;
	title: string;
	kind: CodeItemKind;
	summary: string;
}
