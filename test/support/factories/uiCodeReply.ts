import { createHash } from 'node:crypto';
import {
	codePartInput,
	codeFactText,
	propsPrompt
} from '../../../src/commands/development-tooling/factory-command/factoryRunCodeFacts';

export function uiTestRow(path: string, part: string, planSha256: string) {
	const componentName = path.split('/').at(-1)!.slice(0, -7);
	return {
		part,
		path,
		target: path,
		componentName,
		planSha256,
		content: 'Show ' + part,
		sharedDependencies: []
	};
}

export function uiTestFiles(path: string, ...parts: string[]) {
	const content = parts.map((part) => '<section data-part="' + part + '"></section>').join('\n');
	return { files: [{ path, content }] };
}

const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
export function uiTestBinding(rows: ReturnType<typeof uiTestRow>[]) {
	const design = {
		item: 'synthetic',
		name: 'Stock',
		planCommit: 'b'.repeat(40),
		planSha256: rows[0].planSha256,
		png,
		instructions: ['Use the existing shell.'],
		sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex')
	};
	return (facts: Record<string, unknown>) => ({
		...facts,
		'prepared-targets': rows,
		'judge-rows': rows.map((r) => ({ ...r, status: 'pending-review' })),
		'target APIs': [],
		'approved design': design
	});
}

// Unbound projection is still inspectable, but cannot authorize a model call.
export function unboundProjection(raw: Record<string, unknown>) {
	const { facts } = codePartInput(raw, undefined);
	const prompt = codeFactText(facts);
	return { prompt, instructions: propsPrompt, facts: JSON.parse(prompt) };
}
