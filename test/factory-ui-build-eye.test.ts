import { createHash } from 'node:crypto';
import { linkSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, expect, test } from 'vitest';
import {
	buildEye,
	publicFields
} from '../src/commands/development-tooling/factory-command/uiBuildEye';

const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const planSha256 = hash('plan');
const approved = {
	item: 'sample',
	name: 'Checkout',
	planCommit: 'c'.repeat(40),
	planSha256,
	png: 'parts',
	sheetSha256: hash('parts'),
	instructions: []
};
const req = { part: 'cart', target: 'src/Checkout.svelte' };
const row = { ...req, planSha256, status: 'pending-review' };
const code = 'synthetic-code';
const ok = { ok: true, passed: true };
const evidence = {
	'ui-part-code': code,
	'judge-rows': [row],
	'module-test-result': { ...ok, codeSha256: hash(code) }
};
const facts = { ...evidence, 'part-tester-results': [{ ...req, ...ok }] };
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function image(width: number) {
	const png = new PNG({ width, height: 844, fill: true });
	png.data[3] = 255;
	return PNG.sync.write(png);
}
const images = [image(1440), image(390)];

function staged() {
	const root = mkdtempSync(join(tmpdir(), 'eye-test-'));
	roots.push(root);
	const dir = mkdtempSync(join(root, 'part-'));
	const screenshots = [1440, 390].map((width, i) => {
		const path = join(dir, width + '.png');
		writeFileSync(path, images[i]);
		return { width, height: 844, path, sha256: hash(images[i]) };
	});
	const response = {
		...req,
		...ok,
		planSha256,
		codeSha256: hash(code),
		rowSha256: hash(JSON.stringify(row)),
		screenshots
	};
	const eye = buildEye(root, approved, undefined, evidence);
	return { root, dir, response, eye, record: () => eye.record(req, response) };
}

test('no fixture uses the exact two unpopulated shots once without exposing tester paths', () => {
	const { record, eye, response } = staged();
	record();
	writeFileSync(response.screenshots[0].path, 'replaced after verification');
	expect(eye.uiEyeFacts(facts)).toEqual({
		...facts,
		'approved design': approved,
		'tested screenshots': images.map((bytes, i) => ({
			...req,
			state: 'unpopulated',
			width: i ? 390 : 1440,
			height: 844,
			sha256: hash(bytes),
			png: bytes.toString('base64')
		}))
	});
	expect(() => eye.uiEyeFacts(facts)).toThrow(/tester evidence/);
	expect(record).toThrow(/tester evidence/);
});

test.each(['codeSha256', 'planSha256', 'rowSha256', 'part', 'target', 'passed', 'ok'])(
	'rejects a mismatched %s before accepting evidence',
	(key) => {
		const { response, record } = staged();
		Object.assign(response, { [key]: ['ok', 'passed'].includes(key) ? false : hash('wrong') });
		expect(record).toThrow(/tester evidence/);
	}
);

test.each(['different-directory', 'file-link', 'directory-link', 'hard-link'])(
	'rejects %s captures',
	(kind) => {
		const { root, dir, response, record } = staged();
		const shots = response.screenshots;
		const shot = shots[0];
		const other = join(root, 'other');
		if (kind === 'different-directory') {
			const otherDir = mkdtempSync(join(root, 'part-'));
			shot.path = join(otherDir, '1440.png');
			writeFileSync(shot.path, images[0]);
		}
		if (kind === 'file-link') {
			renameSync(shot.path, other);
			symlinkSync(other, shot.path);
		}
		if (kind === 'directory-link') {
			renameSync(dir, other);
			symlinkSync(other, dir);
		}
		if (kind === 'hard-link') linkSync(shot.path, other);
		expect(record).toThrow(/tester evidence/);
	}
);

test.each(['contents', 'wrong-size', 'digest', 'extra', 'missing', 'repeated'])(
	'rejects %s captures',
	(kind) => {
		const { response, record } = staged();
		const shots = response.screenshots;
		const shot = shots[0];
		if (kind === 'contents') writeFileSync(shot.path, 'bad');
		if (kind === 'wrong-size') {
			writeFileSync(shot.path, images[1]);
			shot.sha256 = hash(images[1]);
		}
		if (kind === 'digest') shot.sha256 = hash('fake');
		if (kind === 'extra') shots.push(shot);
		if (kind === 'missing') shots.pop();
		if (kind === 'repeated') shots[1] = shot;
		expect(record).toThrow(/tester evidence/);
	}
);

test('rejects injected, missing or different review facts', () => {
	const { record, eye } = staged();
	expect(() => eye.uiEyeFacts(facts)).toThrow(/tester evidence/);
	record();
	for (const field of [
		...Object.keys(facts),
		'tested screenshots',
		'visual fixture',
		'approved design'
	]) {
		expect(() => eye.uiEyeFacts({ ...facts, [field]: 'forged' })).toThrow(/tester evidence/);
	}
});

test('retains runner symbol evidence and strips untrusted fixture, attachments and callbacks', () => {
	const key = Symbol('automatic child receipt');
	const original = {
		...req,
		[key]: true,
		visualFixture: { secret: 'fake' },
		visualFixtureSha256: hash('fake'),
		'visual fixture': {},
		'tested screenshots': [],
		'approved design': {},
		'target APIs': [],
		uiCodeFacts: true,
		uiEyeFacts: true,
		'part-tester-results': []
	};
	expect(publicFields(original)).toEqual({ ...req, [key]: true });
	expect(original.visualFixture).toEqual({ secret: 'fake' });
});
