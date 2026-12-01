import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { verifyLockedEvidence } from './lockedEvidence';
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

function collectLiteralValues(value: unknown, out: unknown[]): void {
	out.push(value);
	if (Array.isArray(value)) {
		for (const item of value) collectLiteralValues(item, out);
	} else if (typeof value === 'object' && value !== null) {
		for (const entry of Object.values(value)) collectLiteralValues(entry, out);
	}
}

function parseFixtureValues(literal: string): unknown[] | null {
	try {
		const parsed = Function(`"use strict"; return (${literal});`)();
		const out: unknown[] = [];
		collectLiteralValues(parsed, out);
		return out;
	} catch {
		return null;
	}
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
		const isPropMismatch =
			first.code === 2322 && !msg.includes("is not assignable to type '" + name + "'");
		const priority = isPropMismatch ? 3 : first.code === 2741 ? 2 : first.code === 2322 ? 1 : 0;
		if (priority > bestPriority) {
			bestPriority = priority;
			bestError = `${name}: ${msg}`;
		}
	}
	return { bestError };
}

async function proveRuntimeExportsRow(
	ctx: { unitId: string; caseId: string },
	row: LockedRow,
	sourcePath: string
): Promise<RowShadowResult> {
	const mod = await import(resolve(sourcePath));
	const keys = Object.keys(mod).filter((k) => k !== 'default');
	const ev = verifyLockedEvidence([keys, keys.length], undefined, row.evidence);
	if (!ev.ok) return typeRes(ctx, ev.verdict, ev.reason, 'assertion');
	if (keys.length !== 0) {
		return typeRes(
			ctx,
			'refused',
			`Expected 0 runtime exports, found ${keys.length}.`,
			'assertion'
		);
	}
	return typeRes(
		ctx,
		'proven',
		'compile-proof: verified 0 runtime exports against locked evidence.'
	);
}

export async function proveTypeOnlyRow(
	unitId: string,
	row: LockedRow,
	sourcePath: string
): Promise<RowShadowResult> {
	const ctx = { unitId, caseId: row.caseId ?? 'unnamed' };
	const types = extractExportedTypes(sourcePath);
	if (types.length === 0)
		return typeRes(ctx, 'contract-defect', 'No exported interface or type.', 'bind/setup');
	if (!row.evidence?.values?.length && row.evidence?.throws === undefined) {
		return typeRes(ctx, 'not-expressible', 'Type-only check lacks locked evidence.');
	}
	if (/Object\.keys\(await import\(/i.test(row.call))
		return proveRuntimeExportsRow(ctx, row, sourcePath);
	const literal = extractObjectLiteral(row.call) ?? extractObjectLiteral(row.arrange);
	if (!literal) return typeRes(ctx, 'not-expressible', 'No object literal fixture found.');
	const observed = parseFixtureValues(literal);
	if (!observed) return typeRes(ctx, 'not-expressible', 'Fixture literal could not be evaluated.');
	const { matched, bestError } = findMatchingType(sourcePath, types, literal);
	if (!matched)
		return typeRes(ctx, 'refused', `Fixture not assignable (${bestError}).`, 'bind/setup');
	const badDiags = checkTypeScriptSnippet(
		sourcePath,
		`const _bad: TargetTypes.${matched} = { __harnessInvalidProof__: 1 as const };`
	);
	if (badDiags.length === 0)
		return typeRes(
			ctx,
			'refused',
			`Vacuous proof: ${matched} accepted invalid object.`,
			'assertion'
		);
	const ev = verifyLockedEvidence(observed, undefined, row.evidence);
	if (!ev.ok) return typeRes(ctx, ev.verdict, ev.reason, 'assertion');
	return typeRes(
		ctx,
		'proven',
		`compile-proof: ${matched} verified (${formatDiag(badDiags)}) and matched locked values.`
	);
}
