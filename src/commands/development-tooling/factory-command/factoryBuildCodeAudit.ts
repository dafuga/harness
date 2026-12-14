import { auditSourceText } from '../../../audit/development-tooling/audit';
import { readAuditConfig } from '../../../audit/development-tooling/config';

const CODE_SIZE_AUDIT_RULES = new Set([
	'small-file',
	'small-function',
	'small-class',
	'method-length',
	'max-complexity',
	'max-nesting',
	'separate-type-declarations'
]);

function functionNameAtLine(contents: string, message: string): string | undefined {
	const match = /starting near line (\d+)/i.exec(message);
	if (!match) return undefined;
	const lineIndex = Number(match[1]) - 1;
	const lines = contents.split(/\r?\n/);
	const line = lines[lineIndex] ?? '';
	const fnMatch =
		/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/.exec(line) ??
		/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(|function\b)/.exec(line) ??
		/^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{/.exec(line);
	return fnMatch?.[1];
}

/** Prompt line stating the active harness.audit.json code-size limits for generated files. */
export function codeSizePromptLine(root: string): string {
	const { limits } = readAuditConfig(root);
	return (
		`Code-size limits from harness.audit.json (checked before tests — violations trigger repair): ` +
		`file <= ${limits.maxFileLines} lines, function <= ${limits.maxFunctionLines} lines, ` +
		`complexity <= ${limits.maxComplexity}, nesting <= ${limits.maxNestingDepth}, ` +
		`and place exported type/interface declarations in a companion .types.ts file.`
	);
}

/** Audit one generated source file with the existing Harness audit adapters and format repair findings. */
export function auditGeneratedSourceIssues(root: string, filePath: string, contents: string): string[] {
	const findings = auditSourceText(root, filePath, contents).filter((f) => CODE_SIZE_AUDIT_RULES.has(f.rule));
	return findings.map((f) => {
		const fnName = functionNameAtLine(contents, f.message);
		const fnLabel = fnName ? ` (${fnName})` : '';
		return `${f.path} [${f.rule}]${fnLabel}: ${f.message}`;
	});
}

/** Audit every file in a serialized ui-part-code JSON bundle using harness.audit.json limits. */
export function auditUiBundleCodeSizeIssues(root: string, rawCode: string): string[] {
	if (typeof rawCode !== 'string' || !rawCode.trim()) return [];
	let parsed: { files?: Array<{ path?: unknown; content?: unknown }> };
	try {
		parsed = JSON.parse(rawCode) as { files?: Array<{ path?: unknown; content?: unknown }> };
		if (!Array.isArray(parsed?.files)) return [];
	} catch {
		return [];
	}
	const out: string[] = [];
	for (const entry of parsed.files) {
		if (typeof entry?.path !== 'string' || typeof entry?.content !== 'string') continue;
		out.push(...auditGeneratedSourceIssues(root, entry.path, entry.content));
	}
	return out;
}
