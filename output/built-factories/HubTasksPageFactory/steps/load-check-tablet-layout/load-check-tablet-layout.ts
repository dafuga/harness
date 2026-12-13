function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function malformed(message: string): Error & { code: string } {
  const e = new Error(message) as Error & { code: string };
  e.code = 'MALFORMED_REQUEST';
  return e;
}
function readPositiveNumber(v: unknown): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw malformed('Invalid numeric dimension in tablet-layout-request');
  return v;
}
export async function executeLoadCheckTabletLayout(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) throw malformed('Request must be an object');
  if (!('tablet-layout-request' in input)) throw malformed('Missing tablet-layout-request');
  const raw = input['tablet-layout-request'];
  if (!isRecord(raw)) throw malformed('tablet-layout-request must be an object');
  const viewport = isRecord(raw['viewport']) ? raw['viewport'] : isRecord(raw['dimensions']) ? raw['dimensions'] : isRecord(raw['size']) ? raw['size'] : raw;
  const width = readPositiveNumber(viewport['width']) ?? 768;
  const height = readPositiveNumber(viewport['height']) ?? 1024;
  let sections: Array<Record<string, unknown>> = [];
  if (raw['sections'] !== undefined) {
    if (!Array.isArray(raw['sections'])) throw malformed('sections must be an array');
    for (const s of raw['sections']) {
      if (!isRecord(s)) throw malformed('Each section must be an object');
      if (s['id'] !== undefined && (typeof s['id'] !== 'string' || s['id'].length === 0)) throw malformed('Section id must be a non-empty string');
      readPositiveNumber(s['width']);
      readPositiveNumber(s['height']);
      sections = sections.concat([s]);
    }
  }
  let crops: Array<Record<string, unknown>> = [];
  if (raw['crops'] !== undefined) {
    if (!Array.isArray(raw['crops'])) throw malformed('crops must be an array');
    for (const c of raw['crops']) {
      if (!isRecord(c)) throw malformed('Each crop must be an object');
      if (c['id'] !== undefined && (typeof c['id'] !== 'string' || c['id'].length === 0)) throw malformed('Crop id must be a non-empty string');
      readPositiveNumber(c['width']);
      readPositiveNumber(c['height']);
    }
    crops = raw['crops'] as Array<Record<string, unknown>>;
  }
  if (raw['orientation'] !== undefined && typeof raw['orientation'] !== 'string') throw malformed('orientation must be a string');
  const orientation = width >= height ? 'landscape' : 'portrait';
  const shortSide = Math.min(width, height);
  const isTablet = shortSide >= 600 && shortSide <= 1280;
  const totalSectionHeight = sections.reduce((sum: number, s: Record<string, unknown>) => sum + (typeof s['height'] === 'number' ? (s['height'] as number) : 0), 0);
  const issues: string[] = [];
  if (!isTablet) issues.push('Viewport short side is outside the tablet range');
  if (sections.length > 0 && totalSectionHeight > height) issues.push('Sections exceed viewport height');
  if (typeof raw['orientation'] === 'string' && raw['orientation'] !== orientation) issues.push('Declared orientation does not match viewport dimensions');
  const checks = [
    { id: 'viewport', pass: width > 0 && height > 0, detail: width + 'x' + height },
    { id: 'tablet-size', pass: isTablet, detail: 'short-side ' + shortSide },
    { id: 'orientation', pass: raw['orientation'] === undefined || raw['orientation'] === orientation, detail: orientation },
    { id: 'sections-fit', pass: totalSectionHeight <= height, detail: 'sections-height ' + totalSectionHeight + ' of ' + height },
  ];
  const result = {
    status: issues.length === 0 ? 'pass' : 'fail',
    valid: issues.length === 0,
    isTablet: isTablet,
    orientation: orientation,
    viewport: { width: width, height: height },
    sectionCount: sections.length,
    cropCount: crops.length,
    totalSectionHeight: totalSectionHeight,
    checks: checks,
    issues: issues,
    summary: issues.length === 0 ? 'Tablet layout fits ' + width + 'x' + height + ' ' + orientation + ' viewport' : issues.join('; '),
  };
  return { 'tablet-layout-result': result };
}
