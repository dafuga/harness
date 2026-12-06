import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	readText,
	writeText
} from '../../src/services/planning-collaboration/design-canvas-service/designFiles';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';

const unitId = 'service.planning-collaboration-design-canvas-service-design-files';

function freshDir(): string {
	return mkdtempSync(join(tmpdir(), 'design-canvas-files-'));
}

test('Reads a missing file as null', () => {
	const dir = freshDir();
	try {
		const output = readText(join(dir, 'none.html'));
		expect(output).toBe(null);
		recordExampleCases(
			{
				unitId,
				symbol: 'readText',
				state: 'missing-file-reads-as-null',
				evidence: 'examples-cases',
				file: 'missing-file-reads-as-null.json'
			},
			[{ name: 'readText missing file', input: { path: 'none.html' }, output }]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('Writes text in one step and reads it back', () => {
	const dir = freshDir();
	try {
		const path = join(dir, 'a.html');
		const first = writeText(path, 'one');
		const second = writeText(path, 'two');
		const output = readText(path);
		const entries = readdirSync(dir);
		expect(first).toBeUndefined();
		expect(second).toBeUndefined();
		expect(output).toBe('two');
		expect(entries).toEqual(['a.html']);
		recordExampleCases(
			{
				unitId,
				symbol: 'readText',
				state: 'write-then-read-replaces-text',
				evidence: 'examples-cases',
				file: 'write-then-read-replaces-text.json'
			},
			[
				{
					name: 'writeText first draft',
					input: { path: 'a.html', text: 'one' },
					output: { returned: first === undefined }
				},
				{
					name: 'writeText replaces draft',
					input: { path: 'a.html', text: 'two' },
					output: { returned: second === undefined }
				},
				{ name: 'readText after replace', input: { path: 'a.html' }, output },
				{ name: 'readdir after replace', input: { path: '.' }, output: entries }
			]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('Refuses a path that is not a regular file', () => {
	const dir = freshDir();
	try {
		const sub = join(dir, 'sub');
		mkdirSync(sub);
		let caught: unknown;
		try {
			readText(sub);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(DesignCanvasError);
		const message = caught instanceof DesignCanvasError ? caught.message : null;
		expect(message).toBe(`${sub} is not a regular file.`);
		recordExampleCases(
			{
				unitId,
				symbol: 'readText',
				state: 'directory-is-refused',
				evidence: 'examples-cases',
				file: 'directory-is-refused.json'
			},
			[
				{
					name: 'readText directory',
					input: { path: 'sub' },
					error: {
						name: 'DesignCanvasError',
						message: (message ?? '').split(dir).join('<dir>')
					}
				}
			]
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
