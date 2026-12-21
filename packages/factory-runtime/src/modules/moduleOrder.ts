// @harness-uid u_sakwwa2fu2
const acts = new Set(['read-source', 'apply-change-once', 'send-command', 'reserve-limit']);
const guards = new Set(['check-access', 'verify-signature']);

/** Why a server factory line is unsafe: it reaches data or the outside before any guard. */
export function moduleOrderProblem(line: readonly string[]): string | undefined {
	const guard = line.findIndex((name) => guards.has(name));
	const open = line.find((name, index) => acts.has(name) && (guard < 0 || index < guard));
	return open ? `${open} runs before check-access or verify-signature` : undefined;
}

const imports = /import\s+([^;]*?)\s+from\s+'@dafuga01\/factory-runtime\/modules\/(\w+)'/g;
const comments = /\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm;

function firstUse(code: string, maker: string): number | undefined {
	const made = new RegExp(`(?:const|let)\\s+(\\w+)\\s*=\\s*${maker}\\(`, 'g');
	const uses = [...code.matchAll(made)].map(([, name]) =>
		code.search(new RegExp(`(?<![\\w.])${name}(?:\\.\\w+)?\\(`))
	);
	const found = uses.filter((index) => index >= 0);
	return found.length ? Math.min(...found) : undefined;
}

/**
 * The modules a source file calls, in the order their instances first appear.
 * A guard never called is left out. Any other use that cannot be found sorts first, so an
 * acting module then fails the order rule.
 */
export function moduleLineOf(source: string): string[] {
	const code = source.replace(comments, '');
	return [...code.matchAll(imports)]
		.map(([, clause, file]) => ({
			name: file.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
			at: firstUse(code, /^\{\s*(\w+)\s*,?\s*\}$/.exec(clause)?.[1] ?? '(?!)') ?? -1
		}))
		.filter((entry) => entry.at >= 0 || !guards.has(entry.name))
		.sort((left, right) => left.at - right.at)
		.map((entry) => entry.name);
}
