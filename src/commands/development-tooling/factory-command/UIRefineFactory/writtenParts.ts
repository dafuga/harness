import { badPiece, guarded } from './writtenRules';
import { boundNames, parsePart } from './writtenSyntax';
import type { ParsedPart, SyntaxNode, WrittenFile, WrittenPiece } from './writtenParts.types';

const acts =
	/send|approv|merge|delet|remov|reject|publish|deploy|confirm|revok|grant|\bsign(?!al)|onSign(?!al)|pay(?!load)/i;
/**
 * A part gets styles only when it is listed, or when its own button or script sends or removes.
 * A page that only passes such a callback on to another part does not count.
 */
export function stylesOnly(part: string, source: string) {
	return (
		guarded.test(part) ||
		parsePart(source).pieces.some(({ inHandler, node, text }) => {
			const own = inHandler || node.type === 'FunctionDeclaration' || text.includes('=>');
			return own && acts.test(source.slice(node.start, node.end));
		})
	);
}

/** The conditions of `inner` all still hold, in the same order; new ones may stand between. */
function stillWithin(inner: readonly string[], now: readonly string[]) {
	let at = 0;
	for (const head of now) if (head === inner[at]) at++;
	return at === inner.length;
}

/** Match every old piece with one that is still there, under the same conditions. */
function comparePieces(before: ParsedPart, after: ParsedPart, mayChange: readonly string[]) {
	const left = new Map<string, WrittenPiece[]>();
	for (const piece of after.pieces) left.set(piece.text, [...(left.get(piece.text) ?? []), piece]);
	const listed = new Set(mayChange.map((line) => line.trim()).filter(Boolean));
	const gone: string[] = [];
	for (const { text, node, within } of before.pieces) {
		const same = left.get(text) ?? [];
		const at = same.findIndex((piece) => stillWithin(within, piece.within));
		if (at >= 0) same.splice(at, 1);
		else if (!listed.has(before.source.slice(node.start, node.end).trim()))
			gone.push('Existing code is gone or changed: ' + text.slice(0, 90));
	}
	const kept = new Set([...left.values()].flat());
	return { gone, added: after.pieces.filter((piece) => kept.has(piece)) };
}

/** Names a block gives to what it draws, such as the item of an each block. */
function blockNames(pieces: ParsedPart['pieces']) {
	return pieces.flatMap(({ node }) => {
		if (node.type === 'SnippetBlock') return (node.parameters as SyntaxNode[]).flatMap(boundNames);
		if (node.type !== 'EachBlock') return [];
		const item = node.context ? boundNames(node.context as SyntaxNode) : [];
		return typeof node.index === 'string' ? [...item, node.index] : item;
	});
}

/** Why a returned file may not be written. An empty list means it may. */
export function refusedCode({
	part,
	before,
	after,
	mayChange = [],
	sampleTexts = []
}: WrittenFile): string[] {
	if (before === after) return [];
	if (stylesOnly(part, before)) return [part + ' gets styles only: its code is written by hand'];
	let now: ParsedPart;
	try {
		now = parsePart(after);
	} catch {
		return ['The file is not a valid component'];
	}
	const old = parsePart(before);
	const { gone, added } = comparePieces(old, now, mayChange);
	const names = new Set([...now.props, ...now.locals, ...blockNames(now.pieces)]);
	const scope = { names, callbacks: new Set(old.props) };
	const news = added.map(({ text }) => text).join('\n');
	const copied = sampleTexts
		.map((text) => text.trim())
		.filter((text) => text.length > 3 && news.includes(text))
		.map((text) => 'It holds sample text of the page: ' + text.slice(0, 40));
	return [...new Set([...gone, ...added.flatMap((piece) => badPiece(piece, scope)), ...copied])];
}
