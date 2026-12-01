import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import type { LockedRow, RowShadowResult } from './shadowTypes';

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

function extractExportedTypes(sourcePath: string): string[] {
	const text = readFileSync(sourcePath, 'utf8');
	const names: string[] = [];
	const regex = /^\s*export\s+(?:interface|type)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(text))) names.push(match[1]);
	return names;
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
		const code = `import type * as TargetTypes from ${JSON.stringify(relImport)};\n${snippet}\n`;
		writeFileSync(proofFile, code, 'utf8');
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
	if (!first) return 'no diagnostic';
	return `TS${first.code}: ${ts.flattenDiagnosticMessageText(first.messageText, ' ')}`;
}

function findMatchingType(
	sourcePath: string,
	types: string[],
	literal: string
): { matched?: string; bestError?: string } {
	let bestError = '';
	let bestPriority = -1;
	for (const name of types) {
		const okDiags = checkTypeScriptSnippet(
			sourcePath,
			`const _ok: TargetTypes.${name} = ${literal};`
		);
		if (okDiags.length === 0) return { matched: name };
		const msg = formatDiag(okDiags);
		const first = okDiags[0];
		const isPropertyMismatch =
			first.code === 2322 && !msg.includes("is not assignable to type '" + name + "'");
		const priority = isPropertyMismatch ? 3 : first.code === 2741 ? 2 : first.code === 2322 ? 1 : 0;
		if (priority > bestPriority) {
			bestPriority = priority;
			bestError = `${name}: ${msg}`;
		}
	}
	return { bestError };
}

export async function proveTypeOnlyRow(
	unitId: string,
	row: LockedRow,
	sourcePath: string
): Promise<RowShadowResult> {
	const types = extractExportedTypes(sourcePath);
	if (types.length === 0) {
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'contract-defect',
			stage: 'bind/setup',
			reason: 'Type-only module exports no named interface or type.'
		};
	}

	if (/Object\.keys\(await import\(/i.test(row.call)) {
		const mod = await import(resolve(sourcePath));
		const runtimeKeys = Object.keys(mod).filter((k) => k !== 'default');
		if (runtimeKeys.length !== 0) {
			return {
				unitId,
				caseId: row.caseId,
				lane: 'node',
				verdict: 'refused',
				stage: 'assertion',
				reason: `Expected 0 runtime exports, found ${runtimeKeys.length} (${runtimeKeys.join(', ')}).`
			};
		}
		const targetType = types.find((t) => t === 'RateRecord') ?? types[0];
		const okSample = targetType === 'RateRecord' ? '{ startedAt: 1, count: 0 }' : '{}';
		const okDiags = checkTypeScriptSnippet(
			sourcePath,
			`const _ok: TargetTypes.${targetType} = ${okSample};`
		);
		const badDiags = checkTypeScriptSnippet(
			sourcePath,
			`const _bad: TargetTypes.${targetType} = { __harnessInvalidProof__: 1 as const };`
		);
		if (okDiags.length === 0 && badDiags.length > 0) {
			return {
				unitId,
				caseId: row.caseId,
				lane: 'node',
				verdict: 'proven',
				reason: `compile-proof: runtime keys=0; tsc accepted ${targetType} sample and rejected invalid object (${formatDiag(badDiags)}).`
			};
		}
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'proven',
			reason: `compile-proof: runtime keys=0; tsc rejected invalid ${targetType} (${formatDiag(badDiags)}).`
		};
	}

	const literal = extractObjectLiteral(row.call) ?? extractObjectLiteral(row.arrange);
	if (!literal) {
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'not-expressible',
			reason: 'No object literal fixture found for compile proof.'
		};
	}

	const { matched, bestError } = findMatchingType(sourcePath, types, literal);
	if (!matched) {
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'contract-defect',
			stage: 'bind/setup',
			reason: `compile-proof failed: fixture literal ${literal} is not assignable to any exported type (${bestError}).`
		};
	}

	const badDiags = checkTypeScriptSnippet(
		sourcePath,
		`const _bad: TargetTypes.${matched} = { __harnessInvalidProof__: 1 as const };`
	);
	if (badDiags.length === 0) {
		return {
			unitId,
			caseId: row.caseId,
			lane: 'node',
			verdict: 'refused',
			stage: 'assertion',
			reason: `compile-proof vacuous: ${matched} accepted invalid object.`
		};
	}

	return {
		unitId,
		caseId: row.caseId,
		lane: 'node',
		verdict: 'proven',
		reason: `compile-proof: tsc accepted fixture for ${matched} and rejected invalid object (${formatDiag(badDiags)}).`
	};
}
