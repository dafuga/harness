import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Manifest, Shot } from './checkUnitProtocol.types';
export const referencePath = 'output/build-plans/prototypes/harness-hub';
export const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const hex = /^[0-9a-f]{64}$/;
export function manifestHash(m: Manifest) {
	return digest(
		JSON.stringify({
			schemaVersion: m.schemaVersion,
			prototype: m.prototype,
			approval: m.approval,
			mockFixture: m.mockFixture,
			viewports: m.viewports,
			crops: Object.fromEntries(
				Object.keys(m.crops)
					.sort()
					.map((k) => [k, m.crops[k]])
			),
			missing: m.missing ?? []
		})
	);
}
export function checkedManifest(dir: string) {
	const path = join(dir, 'reference-crops.json');
	if (!existsSync(path)) throw Error('Missing prototype reference manifest');
	const m = JSON.parse(readFileSync(path, 'utf8')) as Manifest & { manifestSha256: string };
	const plan = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8'));
	if (
		m.schemaVersion !== 1 ||
		plan.referenceCropsPath !== 'reference-crops.json' ||
		plan.referenceCropsSha256 !== m.manifestSha256 ||
		manifestHash(m) !== m.manifestSha256
	)
		throw Error('Prototype manifest integrity failure');
	const { artifact, version, sha256 } = m.prototype;
	if (
		artifact !== 'Mkdmryjnj1QL6DHTYBZ91L' ||
		!version ||
		!hex.test(sha256) ||
		!m.mockFixture.designOnlyHidden ||
		!hex.test(m.mockFixture.sha256)
	)
		throw Error('Unexpected prototype source');
	return m;
}
function requireApproval({ approval: a }: Manifest) {
	if (
		a.status !== 'approved' ||
		!a.approvedBy ||
		!Number.isFinite(Date.parse(a.approvedAt)) ||
		!hex.test(a.proofSha256)
	)
		throw Error('Missing prototype approval proof');
}
function entry(m: Manifest, s: Shot) {
	const crop = m.crops[s.id];
	if (!crop) throw Error('Missing prototype reference ' + s.id);
	if (
		crop.id !== s.id ||
		crop.state !== s.state ||
		crop.viewport !== s.viewport ||
		crop.kind !== s.kind ||
		crop.part !== s.part
	)
		throw Error('Reference identity mismatch');
	if (!/^[\w.-]+$/.test(s.id) || crop.file !== 'reference-crops/' + s.id + '.png')
		throw Error('Invalid prototype crop path');
	return crop;
}
export function readReference(root: string, s: Shot) {
	const dir = join(root, referencePath);
	const m = checkedManifest(dir);
	requireApproval(m);
	const crop = entry(m, s);
	const size = m.viewports[s.viewport];
	const [w, h] = s.viewport === 'phone' ? [390, 844] : [1440, 900];
	if (size?.width !== w || size?.height !== h || size?.deviceScaleFactor !== 1)
		throw Error('Prototype viewport mismatch');
	if (s.kind === 'page' && (crop.width !== w || crop.height !== h))
		throw Error('Incorrect prototype page dimensions');
	const image = readFileSync(join(dir, crop.file));
	if (
		digest(image) !== crop.sha256 ||
		image.length !== crop.bytes ||
		image.readUInt32BE(16) !== crop.width ||
		image.readUInt32BE(20) !== crop.height
	)
		throw Error('Prototype image integrity failure');
	return { image, prototype: m.prototype, sha256: crop.sha256 };
}
