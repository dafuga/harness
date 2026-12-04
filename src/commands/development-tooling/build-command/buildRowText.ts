// @harness-uid u_kw7hf3onif
import type { DesignBox, DesignElement } from './designElement.types';

/** One piece of what an element shows: a run of its own text, or an element drawn inside it. */
interface Piece {
	text: string;
	box: DesignBox;
	/** A run of the element's own text, not an element inside it. */
	own: boolean;
}

/** What a person reads at one element, when that is more than the element's own text. */
export interface ReadText {
	/** Its own text and the text of the elements drawn in it, in the order read. */
	value: string;
	/** The runs of its own text, each as the design tree lists it. */
	runs: string[];
}

type Children = Map<string, DesignElement[]>;

/** The plan cuts every text at this length: a piece this long may have lost its end. */
const cutAt = 140;
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const worded = (text: string) => /[\p{L}\p{N}]/u.test(text);
const shared = (from: number, size: number, other: number, otherSize: number) =>
	Math.min(from + size, other + otherSize) - Math.max(from, other);
/** How much two boxes share from top to bottom, and from side to side: negative when apart. */
const down = (one: DesignBox, other: DesignBox) => shared(one.y, one.height, other.y, other.height);
const across = (one: DesignBox, other: DesignBox) => shared(one.x, one.width, other.x, other.width);
/** Two boxes on one line of text: they share half the height of the lower of the two. */
const level = (one: DesignBox, other: DesignBox) =>
	down(one, other) * 2 >= Math.min(one.height, other.height);

/**
 * Pure: whether `one` is read before `other`, from their boxes alone; undefined when the boxes do
 * not say. Side by side on a line, the left one is first. One above the other, the upper one is.
 * A box that reaches into another is text that wraps around it: the one that starts on an earlier
 * line is first, and of two that start on one line the lower one, for wrapped text runs on to
 * the end of the line it starts on.
 */
export function readBefore(one: DesignBox, other: DesignBox, line: number): boolean | undefined {
	if (across(one, other) <= 2) return level(one, other) ? one.x < other.x : one.y < other.y;
	if (down(one, other) <= 2) return one.y < other.y;
	if (Math.abs(one.y - other.y) * 2 >= line) return one.y < other.y;
	if (Math.abs(one.height - other.height) * 2 < line) return undefined;
	return one.height < other.height;
}

/** Two rows of pieces, each listed in the order read, as one row; undefined when unsure. */
function merged(runs: Piece[], kids: Piece[]): Piece[] | undefined {
	const line = Math.min(...[...runs, ...kids].map((piece) => piece.box.height));
	const read: Piece[] = [];
	let [run, kid] = [0, 0];
	while (run < runs.length && kid < kids.length) {
		const first = readBefore(runs[run].box, kids[kid].box, line);
		if (first === undefined) return undefined;
		read.push(first ? runs[run++] : kids[kid++]);
	}
	read.push(...runs.slice(run), ...kids.slice(kid));
	// A piece the boxes place before the one it follows was not drawn in the order listed.
	const turned = read.some(
		(piece, at) => at > 0 && readBefore(piece.box, read[at - 1].box, line) === true
	);
	return turned ? undefined : read;
}

/**
 * The pieces as one text, single spaces between, none before a mark that closes ("?") or after
 * one that opens. Undefined when it would not be what is read: a piece before the last may have
 * been cut short, or a glyph drawn in an element (an icon, a separator) stands between words.
 */
function sentence(pieces: Piece[]): string | undefined {
	const cut = pieces.slice(0, -1).some((piece) => piece.text.length >= cutAt);
	if (cut || pieces.some((piece) => !piece.own && !worded(piece.text))) return undefined;
	const text = pieces.map((piece) => piece.text).join(' ');
	return tidy(text.replace(/ (?=[,.;:!?%)\]}»”’])/gu, '').replace(/(?<=[([{«“‘¿¡]) /gu, ''));
}

/** An element's pieces: the runs of its own text, and the elements under it that show a text. */
function piecesOf(element: DesignElement, tree: Children, texts: Map<string, string | undefined>) {
	const under = tree.get(element.id) ?? [];
	const runs = under
		.filter((child) => child.tag === 'text')
		.map((child): Piece => ({ text: tidy(child.text), box: child.rect, own: true }));
	const inner = under
		.filter((child) => child.tag !== 'text')
		.map((child) => ({ text: wholeText(child, tree, texts), box: child.rect, own: false }));
	const unsure = inner.some((kid) => kid.text === undefined);
	const kids = inner.filter((kid): kid is Piece => Boolean(kid.text));
	// A run the tree does not list has no box: where its words are read is not known.
	const own = tidy(element.text);
	const listed = own.length >= cutAt || tidy(runs.map((run) => run.text).join(' ')) === own;
	return { runs, kids, sure: !unsure && listed, bare: inner.length === 0 };
}

/** Everything a person reads in an element, in order; '' for nothing, undefined when unsure. */
function wholeText(
	element: DesignElement,
	tree: Children,
	texts: Map<string, string | undefined>
): string | undefined {
	if (texts.has(element.id)) return texts.get(element.id);
	const { runs, kids, sure, bare } = piecesOf(element, tree, texts);
	const order = sure && !bare ? merged(runs, kids) : undefined;
	const ends = (order ?? []).filter((piece) => piece.own || worded(piece.text));
	const read = bare ? tidy(element.text) : order && (ends.length ? sentence(trim(order)) : '');
	texts.set(element.id, read);
	return read;
}

/** The pieces from the first to the last that `kept` holds; none when it holds none. */
function between(pieces: Piece[], kept: (piece: Piece) => boolean): Piece[] {
	const held = pieces.flatMap((piece, at) => (kept(piece) ? [at] : []));
	return held.length ? pieces.slice(held[0], held[held.length - 1] + 1) : [];
}

/** The pieces without the glyphs elements draw before the first word and after the last. */
const trim = (pieces: Piece[]) => between(pieces, (piece) => piece.own || worded(piece.text));

/** One element's line of text, when elements are drawn in it; undefined for its own text alone. */
function lineText(
	element: DesignElement,
	tree: Children,
	texts: Map<string, string | undefined>
): ReadText | undefined {
	const { runs, kids, sure } = piecesOf(element, tree, texts);
	if (!sure || !kids.length || !runs.some((run) => worded(run.text))) return undefined;
	const order = merged(runs, kids);
	if (!order) return undefined;
	// An element is part of the line when it is drawn on a line of the text, or between two runs.
	const inline = (piece: Piece) =>
		piece.own || (worded(piece.text) && runs.some((run) => level(run.box, piece.box)));
	const line = between(order, inline);
	const value = line.some((piece) => !piece.own) ? sentence(line) : undefined;
	return value ? { value, runs: runs.map((run) => run.text) } : undefined;
}

/**
 * Pure: what a person reads at each element whose own text shares its lines with elements drawn
 * in it, such as a sentence with a value in a span: the runs of its own text and the whole text
 * of those elements, in the order the design draws them. The design tree lists an element's own
 * text without them, and the runs and the elements apart, so the order is read from their boxes.
 * Nothing is given for an element that shows only its own text, and nothing where the tree does
 * not say for sure what is read: a text cut short, a run it does not list, boxes that give no
 * order, a glyph between the words. Such an element keeps its own text as the tree has it.
 */
export function readTexts(elements: DesignElement[]): Map<string, ReadText> {
	const tree: Children = new Map();
	for (const element of elements)
		tree.set(element.parent, [...(tree.get(element.parent) ?? []), element]);
	const texts = new Map<string, string | undefined>();
	const reads = new Map<string, ReadText>();
	for (const element of elements.filter((one) => one.tag !== 'text')) {
		const read = lineText(element, tree, texts);
		if (read) reads.set(element.id, read);
	}
	return reads;
}
