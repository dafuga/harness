/** One whole component file a model returned, beside the file as it is. */
export interface WrittenFile {
	part: string;
	before: string;
	after: string;
	/** Exact lines of the old file that a listed difference allows to change. */
	mayChange?: readonly string[];
	/** Text of the page's sample data, which a component may never hold itself. */
	sampleTexts?: readonly string[];
}

export type SyntaxNode = { type: string; start: number; end: number } & Record<string, unknown>;

export interface WrittenPiece {
	text: string;
	node: SyntaxNode;
	inHandler: boolean;
	/** The conditions and lists it is drawn under, outermost first. */
	within: string[];
}

/** What added code may read, and the callbacks its buttons may call. */
export interface WrittenScope {
	names: Set<string>;
	callbacks: Set<string>;
}

export interface ParsedPart {
	source: string;
	/** Names the component receives. */
	props: string[];
	/** Names it declares or imports itself. */
	locals: string[];
	/** Every piece that must survive: statements, props, attributes, blocks, text. */
	pieces: WrittenPiece[];
}
