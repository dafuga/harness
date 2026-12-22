function cropUnreadable(): Error {
  const e = new Error('CROP_UNREADABLE') as Error & { code?: string };
  e.code = 'CROP_UNREADABLE';
  return e;
}
function isNonEmptyText(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}
function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export async function executeReadCropContent(input: Record<string, unknown>, deps: { "crop-data": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const target = input?.['validated target name'] ?? null;
  const cropsInput = input?.['vision-checked crops'] ?? null;
  const inventory = input?.['DOM element inventory'] ?? null;
  const shared = input?.['plan-shared output'] ?? null;
  let result: Record<string, unknown>;
  try {
    const fn = deps?.['crop-data'];
    if (typeof fn !== 'function') throw cropUnreadable();
    result = await fn('read', { target, crops: cropsInput, inventory, shared });
  } catch {
    throw cropUnreadable();
  }
  if (!isObject(result)) throw cropUnreadable();
  const crops = result.crops;
  const parts = result.parts;
  const records = result.records;
  if (!Array.isArray(crops) || !Array.isArray(parts) || !Array.isArray(records)) throw cropUnreadable();
  const seenIds = new Set<string>();
  const enriched: Record<string, unknown>[] = [];
  for (const cropRaw of crops as unknown[]) {
    if (!isObject(cropRaw)) throw cropUnreadable();
    const id = cropRaw.id;
    const part = cropRaw.part;
    const sha256 = cropRaw.sha256;
    if (!isNonEmptyText(id) || !isNonEmptyText(part) || !isNonEmptyText(sha256)) throw cropUnreadable();
    if (seenIds.has(id as string)) throw cropUnreadable();
    seenIds.add(id as string);
    const shows = cropRaw.shows;
    if (!isObject(shows)) throw cropUnreadable();
    for (const key of ['texts', 'pictures', 'icons', 'counts', 'values', 'states']) {
      if (!Array.isArray(shows[key])) throw cropUnreadable();
    }
    let partSha256: unknown = undefined;
    for (const pRaw of parts as unknown[]) {
      if (!isObject(pRaw)) continue;
      if (pRaw.part === part && isNonEmptyText(pRaw.sha256)) { partSha256 = pRaw.sha256; break; }
    }
    if (!isNonEmptyText(partSha256)) throw cropUnreadable();
    enriched.push({ ...cropRaw, partSha256 });
  }
  const current: unknown[] = [];
  for (const crop of enriched) {
    for (const recRaw of records as unknown[]) {
      if (!isObject(recRaw)) continue;
      const recCrop = recRaw.crop;
      if (!isObject(recCrop)) continue;
      if (recCrop.id === crop.id && recCrop.sha256 === crop.sha256 && recRaw.partSha256 === crop.partSha256) {
        current.push(recRaw);
        break;
      }
    }
  }
  return { 'crop contents': { crops: enriched, parts }, 'current test data': current };
}
