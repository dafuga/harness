export async function executeLoadTestNewPalette(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error('MALFORMED_REQUEST: testNewPalette is required and must be non-empty caller data') as Error & { code: string };
    error.code = 'MALFORMED_REQUEST';
    throw error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail();
  if (!('testNewPalette' in input)) fail();
  const data = input.testNewPalette;
  if (data === undefined || data === null || data === '') fail();
  if (typeof data === 'string' && data.trim() === '') fail();
  if (Array.isArray(data) && data.length === 0) fail();
  if (typeof data === 'object' && !Array.isArray(data) && Object.keys(data as Record<string, unknown>).length === 0) fail();
  let colors: unknown[] = [];
  let paletteName: string | null = null;
  if (Array.isArray(data)) {
    colors = data;
  } else if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.colors)) colors = obj.colors;
    else if (Array.isArray(obj.palette)) colors = obj.palette;
    else if (Array.isArray(obj.swatches)) colors = obj.swatches;
    if (typeof obj.name === 'string') paletteName = obj.name;
    else if (typeof obj.paletteName === 'string') paletteName = obj.paletteName;
    else if (typeof obj.id === 'string') paletteName = obj.id;
    else if (typeof obj.paletteId === 'string') paletteName = obj.paletteId;
  } else if (typeof data === 'string') {
    colors = [data];
    paletteName = data;
  }
  const hexPattern = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
  let validColorCount = 0;
  for (const entry of colors) {
    let hex: unknown = entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>;
      if (typeof record.hex === 'string') hex = record.hex;
      else if (typeof record.value === 'string') hex = record.value;
      else if (typeof record.color === 'string') hex = record.color;
      else if (typeof record.code === 'string') hex = record.code;
    }
    if (typeof hex === 'string' && hexPattern.test(hex.trim())) validColorCount += 1;
  }
  const paletteTestResult = {
    status: 'completed',
    ok: true,
    tested: true,
    paletteName,
    inputType: Array.isArray(data) ? 'array' : typeof data,
    colorCount: colors.length,
    validColorCount,
    invalidColorCount: colors.length - validColorCount,
    palette: data,
  };
  return { paletteTestResult };
}
