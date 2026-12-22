import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { loadChromium } from '../../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { loadPrototypeSource } from '../../../planning-collaboration/design-command/prototypeReferenceCropper';
import { verifyCropFile } from '../../../planning-collaboration/design-command/prototypeReferenceCropsFiles';
import { readAndVerifyReferenceCrops } from '../../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type {
	ReferenceCropEntry,
	ReferenceCropsManifest
} from '../../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { FactoryJsonRecord } from '../factoryBuild.types';
import { readScenes } from './cropScenes';
import { readPartSources } from './partProps';
import { shownContent } from './shownContent';

const planDir = 'output/build-plans/prototypes/harness-hub';
const recordsDir = join(planDir, 'test-data');
const componentDirs = [
	'packages/reports/src/components/projects-sessions/hub-home',
	'packages/reports/src/components/shared-primitives',
	'packages/hub/src/components/projects-sessions',
	'packages/hub/src/components/shared-primitives',
	'packages/hub/src/built/components/shared-primitives'
];
const id = z.string().regex(/^[\w-]{1,160}$/);
const readSchema = z.looseObject({
	target: z.string().regex(/^[A-Za-z][\w-]{0,95}$/),
	crops: z
		.array(z.looseObject({ id }))
		.nullish()
		.transform((crops) => crops ?? undefined)
});
const recordSchema = z.looseObject({ crop: z.looseObject({ id }) });
const writeSchema = z.looseObject({ records: z.array(recordSchema).min(1) });

function componentFile(root: string, part: string): string | undefined {
	return componentDirs.map((dir) => join(root, dir, `${part}.svelte`)).find(existsSync);
}

/** The crops asked for, or every crop of the target when none is named. */
function wantedCrops(manifest: ReferenceCropsManifest, request: z.infer<typeof readSchema>) {
	const all = Object.values(manifest.crops);
	if (!request.crops) return all.filter((crop) => crop.part === request.target);
	return request.crops.map((wanted) => {
		const crop = all.find((entry) => entry.id === wanted.id);
		if (!crop) throw Error(`${wanted.id} is not an approved crop`);
		return crop;
	});
}

/** The published prototype the crops were taken from, known by its content. */
function prototypeSource(root: string, manifest: ReferenceCropsManifest) {
	const { version, sha256 } = manifest.prototype;
	const pattern = join(homedir(), '.harness-artifacts', '*', `source-${version}`, 'index.html');
	for (const source of globSync(pattern)) {
		const loaded = loadPrototypeSource({ root, source, outDir: '', approval: manifest.approval });
		if (loaded.sha256 === sha256) return loaded;
	}
	throw Error(`The approved prototype ${version} is not on this computer`);
}

function partSources(root: string, crops: ReferenceCropEntry[]) {
	const names = [...new Set(crops.map((crop) => crop.part))];
	return readPartSources(
		root,
		names.map((part) => {
			const file = componentFile(root, part);
			if (!file) throw Error(`${part} has no component`);
			return { part, file };
		})
	);
}

const recordPath = (root: string, crop: string) => join(root, recordsDir, `${crop}.json`);

/** `crop-data:read`: what each crop shows, what its part accepts and the records saved earlier. */
export async function readCropData(root: string, request: FactoryJsonRecord) {
	const manifest = readAndVerifyReferenceCrops(join(root, planDir));
	const crops = wantedCrops(manifest, readSchema.parse(request));
	for (const crop of crops) verifyCropFile(join(root, planDir), crop);
	const parts = partSources(root, crops);
	const source = prototypeSource(root, manifest);
	const browser = await (await loadChromium(root)).launch({ headless: true, timeout: 30_000 });
	const readings = await readScenes(browser, source, crops).finally(() => browser.close());
	const fixed = new Map(parts.map(({ part, fixedTexts }) => [part, fixedTexts]));
	return {
		crops: crops.map(({ id: crop, part, state, viewport, sha256, crop: at }) => ({
			...{ id: crop, part, state, viewport, sha256 },
			box: { x: at.x, y: at.y, width: at.width, height: at.height },
			padding: readings.get(crop)!.padding,
			width: at.width,
			fixedTime: manifest.mockFixture.fixedTime,
			shows: shownContent(readings.get(crop)!.drawn, fixed.get(part)!)
		})),
		parts,
		records: crops
			.map((crop) => recordPath(root, crop.id))
			.filter(existsSync)
			.map((path) => JSON.parse(readFileSync(path, 'utf8')) as unknown)
	};
}

/** `crop-data:write`: one file per crop beside the approved crops. Nothing else is touched. */
export function writeCropData(root: string, request: FactoryJsonRecord) {
	const { records } = writeSchema.parse(request);
	const { crops } = readAndVerifyReferenceCrops(join(root, planDir));
	for (const { crop } of records)
		if (!Object.hasOwn(crops, crop.id)) throw Error(`${crop.id} is not an approved crop`);
	mkdirSync(join(root, recordsDir), { recursive: true });
	for (const record of records)
		writeFileSync(recordPath(root, record.crop.id), JSON.stringify(record, null, '\t') + '\n');
	return { written: records.map((record) => record.crop.id) };
}
