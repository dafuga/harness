import { parse } from 'svelte/compiler';
import { z } from 'zod';
import { assertNewTarget, type newTargetContract } from './factoryUiNewTarget';

function invalid(): never {
	throw new Error('Invalid fixture target source');
}
const file = z.strictObject({ path: z.string().max(512), content: z.string().max(1024 * 1024) });
const wave = z.strictObject({ files: z.array(file).min(1).max(100) });

function isolated(content: string) {
	// Also reject escape-encoded import specifiers, computed imports and test-only modules.
	const literal = content.replace(
		/\\(?:x([a-f\d]{2})|u([a-f\d]{4})|u\{([a-f\d]{1,6})\})/gi,
		(_, x, u, b) => String.fromCodePoint(parseInt(x ?? u ?? b, 16))
	);
	if (
		/visual-fixture|build-approvals|factory(?:Run)?Ui(?:VisualFixture|Fixture|NewTarget)/i.test(
			literal
		)
	)
		invalid();
	if (/\b(?:import|require)\s*(?:\/\*[\s\S]*?\*\/\s*)?\(|\bimport\.meta\.glob\b/.test(literal))
		invalid();
}

const imports = new Set([
	'ImportDeclaration',
	'ImportExpression',
	'Import',
	'TSImportType',
	'TSImportEqualsDeclaration',
	'MetaProperty',
	'ExportAllDeclaration'
]);
// Inspect syntax, not the rendered text. A label such as "Import history" is harmless.
function noImports(node: unknown): void {
	if (!node || typeof node !== 'object') return;
	const value = node as Record<string, unknown>;
	checkNode(value);
	for (const child of Object.values(value)) noImports(child);
}

type Target = { path: string; contract?: z.infer<typeof newTargetContract> };
export function checkFixtureWave(code: unknown, paths: Set<string>, targets: Target[]) {
	const contracts = new Map(
		targets.filter((t) => t.contract && paths.has(t.path)).map((t) => [t.path, t.contract])
	);
	if (code === undefined && !contracts.size) return;
	const { files } = wave.parse(JSON.parse(z.string().parse(code)));
	const remaining = new Set(paths);
	for (const { path, content } of files) {
		if (!remaining.delete(path)) invalid();
		isolated(content);
		const contract = contracts.get(path);
		if (!contract) continue;
		noImports(parse(content, { modern: true }));
		assertNewTarget(content, contract);
	}
	if (remaining.size) invalid();
}

function checkNode(value: Record<string, unknown>) {
	if (typeof value.type === 'string' && imports.has(value.type)) invalid();
	if (value.type === 'ExportNamedDeclaration' && value.source) invalid();
	if (value.type === 'Identifier' && value.name === 'require') invalid();
	if (value.type === 'Atrule' && value.name === 'import') invalid();
}
