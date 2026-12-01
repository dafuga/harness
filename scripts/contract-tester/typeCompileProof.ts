import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import type { FailureStage, LockedRow, RowShadowResult, ShadowVerdict } from './shadowTypes';

function typeRes(
	ctx: { unitId: string; caseId: string },
	verdict: ShadowVerdict,
	reason: string,
	stage?: FailureStage
): RowShadowResult {
	return { ...ctx, lane: 'node', verdict, ...(stage ? { stage } : {}), reason };
}

export function isTypeOnlyModule(sourceFiles: string[]): boolean {
	if (sourceFiles.length === 0) return false;
	for (const file of sourceFiles) {
		if (!file.endsWith('.types.ts')) return false;
		const text = readFileSync(file, 'utf8');
		if (/^\s*export\s+(?:async\s+)?(?:const|let|var|function|class|enum|default)\b/m.test(text)) {
			return false;
		}
	}
	return true;
}

function extractExportedTypes(sourcePath: string): Set<string> {
	const text = readFileSync(sourcePath, 'utf8');
	const names = new Set<string>();
	const regex = /^\s*export\s+(?:interface|type)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(text))) names.add(match[1]);
	return names;
}

function resolveSubjectType(subject?: string): string | null {
	if (!subject) return null;
	const root = subject.trim().split('.')[0]?.trim() ?? '';
	return /^[A-Za-z_][A-Za-z0-9_]*$/.test(root) ? root : null;
}

function extractObjectLiteral(text: string): string | null {
	const start = text.indexOf('{');
	if (start === -1) return null;
	let depth = 0;
	for (let i = start; i < text.length; i++) {
		if (text[i] === '{') depth++;
		else if (text[i] === '}') {
			depth--;
			if (depth === 0) return text.slice(start, i + 1);
		}
	}
	return null;
}

function checkTypeScriptSnippet(sourcePath: string, snippet: string): ts.Diagnostic[] {
	const tempDir = mkdtempSync(join(tmpdir(), 'harness-type-proof-'));
	const proofFile = join(tempDir, 'proof.ts');
	try {
		const relImport = resolve(sourcePath).replace(/\.ts$/, '');
		writeFileSync(
			proofFile,
			`import type * as TargetTypes from ${JSON.stringify(relImport)};\n${snippet}\n`
		);
		const options: ts.CompilerOptions = {
			noEmit: true,
			strict: true,
			skipLibCheck: true,
			target: ts.ScriptTarget.ESNext,
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			baseUrl: dirname(sourcePath)
		};
		const program = ts.createProgram([proofFile], options);
		const sf = program.getSourceFile(proofFile);
		return sf ? [...program.getSemanticDiagnostics(sf)] : [];
	} finally {
		rmSync(tempDir, { recursive: true, force: true });
	}
}

function formatDiag(diags: ts.Diagnostic[]): string {
	const first = diags[0];
	return first
		? `TS${first.code}: ${ts.flattenDiagnosticMessageText(first.messageText, ' ')}`
		: 'no diagnostic';
}

export async function proveTypeOnlyRow(
	unitId: string,
	row: LockedRow,
	sourcePath: string
): Promise<RowShadowResult> {
	const ctx = { unitId, caseId: row.caseId ?? 'unnamed' };
	const exportedTypes = extractExportedTypes(sourcePath);
	if (exportedTypes.size === 0) {
		return typeRes(ctx, 'contract-defect', 'No exported interface or type.', 'bind/setup');
	}
	if (row.evidence?.throws !== undefined) {
		return typeRes(ctx, 'not-expressible', 'Type-only compile proof does not run throw checks.');
	}
	const typeName = resolveSubjectType(row.subject);
	if (!typeName) {
		return typeRes(
			ctx,
			'not-expressible',
			'Type-only check must name an exported target type in subject.'
		);
	}
	if (!exportedTypes.has(typeName)) {
		return typeRes(
			ctx,
			'refused',
			`Named subject type "${typeName}" is not exported by ${basename(sourcePath)}.`,
			'bind/setup'
		);
	}
	const literal = extractObjectLiteral(row.call) ?? extractObjectLiteral(row.arrange);
	if (!literal) return typeRes(ctx, 'not-expressible', 'No object literal fixture found.');
	const okDiags = checkTypeScriptSnippet(
		sourcePath,
		`const _ok: TargetTypes.${typeName} = ${literal};`
	);
	if (okDiags.length > 0) {
		return typeRes(
			ctx,
			'refused',
			`Type "${typeName}" rejected fixture (${formatDiag(okDiags)}).`,
			'assertion'
		);
	}
	const badDiags = checkTypeScriptSnippet(
		sourcePath,
		`const _bad: TargetTypes.${typeName} = { __harnessInvalidProof__: 1 as const };`
	);
	if (badDiags.length === 0) {
		return typeRes(
			ctx,
			'refused',
			`Vacuous proof: "${typeName}" accepted invalid object.`,
			'assertion'
		);
	}
	return typeRes(
		ctx,
		'proven',
		`compile-proof: TargetTypes.${typeName} accepted fixture and rejected invalid shape (${formatDiag(badDiags)}).`
	);
}
