type Bounds = { x: number; y: number; width: number; height: number };
export async function executeSelectAndCrop(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(code + ': ' + message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const isRecord = (candidate: unknown): candidate is Record<string, unknown> => typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate);
  const getField = (obj: Record<string, unknown>, hyphen: string, camel: string): unknown => {
    if (Object.prototype.hasOwnProperty.call(obj, hyphen)) return obj[hyphen];
    if (Object.prototype.hasOwnProperty.call(obj, camel)) return obj[camel];
    return undefined;
  };
  const readBounds = (source: unknown): Bounds | null => {
    if (!isRecord(source)) return null;
    const candidates: Record<string, unknown>[] = [source];
    const nestedKeys: string[] = ['bounds', 'crop', 'cropBounds', 'unionCrop', 'union', 'boundingBox', 'rect'];
    for (const key of nestedKeys) {
      const nested = source[key];
      if (isRecord(nested)) candidates.push(nested);
    }
    for (const src of candidates) {
      const minX = src['minX'];
      const maxX = src['maxX'];
      const minY = src['minY'];
      const maxY = src['maxY'];
      if (typeof minX === 'number' && typeof minY === 'number' && typeof maxX === 'number' && typeof maxY === 'number' && Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY)) {
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
      }
      const xRaw = typeof src['x'] === 'number' ? src['x'] : src['left'];
      const yRaw = typeof src['y'] === 'number' ? src['y'] : src['top'];
      const wRaw = typeof src['width'] === 'number' ? src['width'] : src['w'];
      const hRaw = typeof src['height'] === 'number' ? src['height'] : src['h'];
      if (typeof xRaw === 'number' && typeof yRaw === 'number' && typeof wRaw === 'number' && typeof hRaw === 'number' && Number.isFinite(xRaw) && Number.isFinite(yRaw) && Number.isFinite(wRaw) && Number.isFinite(hRaw)) {
        return { x: xRaw, y: yRaw, width: wRaw, height: hRaw };
      }
    }
    return null;
  };
  if (!isRecord(input)) {
    throw makeError('INVALID_INPUTS', 'Input must be an object with section-plan, shared-plan, artboard-captures and layout-crops.');
  }
  const sectionPlan = getField(input, 'section-plan', 'sectionPlan');
  const sharedPlan = getField(input, 'shared-plan', 'sharedPlan');
  const artboardCaptures = getField(input, 'artboard-captures', 'artboardCaptures');
  const layoutCrops = getField(input, 'layout-crops', 'layoutCrops');
  const present = (candidate: unknown): boolean => {
    if (candidate === undefined || candidate === null) return false;
    if (typeof candidate === 'string' && candidate.trim() === '') return false;
    if (Array.isArray(candidate) && candidate.length === 0) return false;
    if (isRecord(candidate) && Object.keys(candidate).length === 0) return false;
    return true;
  };
  if (!present(sectionPlan) || !present(sharedPlan) || !present(artboardCaptures) || !present(layoutCrops)) {
    throw makeError('INVALID_INPUTS', 'Input must include section-plan, shared-plan, artboard-captures and layout-crops.');
  }
  if (!isRecord(sectionPlan) || !isRecord(sharedPlan)) {
    throw makeError('INVALID_INPUTS', 'section-plan and shared-plan must be objects.');
  }
  if (!(Array.isArray(artboardCaptures) || isRecord(artboardCaptures)) || !(Array.isArray(layoutCrops) || isRecord(layoutCrops))) {
    throw makeError('INVALID_INPUTS', 'artboard-captures and layout-crops must be arrays or objects.');
  }
  const elementBounds = new Map<string, Bounds>();
  function collect(current: unknown): void {
    if (Array.isArray(current)) {
      for (const item of current) collect(item);
      return;
    }
    if (!isRecord(current)) return;
    const idRaw = current['elementId'] !== undefined ? current['elementId'] : current['id'];
    if (typeof idRaw === 'string' && idRaw.trim() !== '') {
      const foundBounds = readBounds(current);
      if (foundBounds !== null && !elementBounds.has(idRaw)) elementBounds.set(idRaw, foundBounds);
    }
    for (const key of Object.keys(current)) collect(current[key]);
  }
  collect(artboardCaptures);
  collect(layoutCrops);
  if (!deps || typeof deps.model !== 'function') {
    throw makeError('INVALID_INPUTS', 'A model function is required.');
  }
  const prompt = 'Select design elements for each part and compute exact union crops. Inputs are section-plan, shared-plan, artboard-captures and layout-crops. Select elements belonging to each part, compute the exact union crop from selected element bounds using minimum x and y and maximum right and bottom edges, and return part-crops as an array of objects with partId, selectedElementIds and crop with x, y, width and height. If the design is not approved, return refused true, error DESIGN_NOT_APPROVED and an empty part-crops array.';
  const reply: Record<string, unknown> = await deps.model({ prompt: prompt, facts: input });
  if (!isRecord(reply)) {
    throw makeError('VALIDATION_FAILED', 'Model reply must be an object.');
  }
  const rawPartCrops: unknown = Object.prototype.hasOwnProperty.call(reply, 'part-crops') ? reply['part-crops'] : reply['partCrops'];
  const statusRaw = reply['status'];
  const statusText = typeof statusRaw === 'string' ? statusRaw.toLowerCase() : '';
  const decisionRaw = reply['decision'];
  const decisionText = typeof decisionRaw === 'string' ? decisionRaw.toLowerCase() : '';
  const errorRaw = reply['error'] !== undefined ? reply['error'] : reply['errorCode'] !== undefined ? reply['errorCode'] : reply['code'];
  const errorText = typeof errorRaw === 'string' ? errorRaw : '';
  const refusedFlag = reply['refused'] === true || reply['refusal'] === true;
  const approvedFalse = reply['approved'] === false || reply['designApproved'] === false;
  const statusRefused = statusText === 'refused' || statusText === 'not_approved' || statusText === 'design_not_approved' || statusText === 'denied' || statusText === 'rejected';
  const decisionRefused = decisionText === 'refused' || decisionText === 'not_approved' || decisionText === 'design_not_approved' || decisionText === 'denied' || decisionText === 'rejected';
  if (refusedFlag || approvedFalse || statusRefused || decisionRefused || errorText === 'DESIGN_NOT_APPROVED') {
    const refusalError = makeError('DESIGN_NOT_APPROVED', 'Design is not approved for selection and cropping.');
    const carrier = refusalError as unknown as Record<string, unknown>;
    carrier['part-crops'] = rawPartCrops === undefined ? [] : rawPartCrops;
    carrier['partCrops'] = rawPartCrops === undefined ? [] : rawPartCrops;
    throw refusalError;
  }
  const knownCodes: string[] = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED', 'MODEL_FAILURE'];
  if (errorText !== '' && knownCodes.indexOf(errorText) >= 0) {
    const codedError = makeError(errorText, 'Model reply reported an error.');
    const codedCarrier = codedError as unknown as Record<string, unknown>;
    codedCarrier['part-crops'] = rawPartCrops === undefined ? [] : rawPartCrops;
    throw codedError;
  }
  if (rawPartCrops === undefined) {
    throw makeError('VALIDATION_FAILED', 'Model reply is missing part-crops.');
  }
  if (!Array.isArray(rawPartCrops)) {
    throw makeError('VALIDATION_FAILED', 'part-crops must be an array.');
  }
  if (rawPartCrops.length === 0) {
    throw makeError('VALIDATION_FAILED', 'part-crops must contain at least one part crop.');
  }
  for (const entryRaw of rawPartCrops) {
    if (!isRecord(entryRaw)) {
      throw makeError('VALIDATION_FAILED', 'Each part crop must be an object.');
    }
    const partRaw = entryRaw['partId'] !== undefined ? entryRaw['partId'] : entryRaw['part'] !== undefined ? entryRaw['part'] : entryRaw['sectionId'] !== undefined ? entryRaw['sectionId'] : entryRaw['id'];
    const partOk = (typeof partRaw === 'string' && partRaw.trim() !== '') || (typeof partRaw === 'number' && Number.isFinite(partRaw));
    if (!partOk) {
      throw makeError('VALIDATION_FAILED', 'Each part crop must have a part identifier.');
    }
    const cropBounds = readBounds(entryRaw);
    if (cropBounds === null) {
      throw makeError('VALIDATION_FAILED', 'Each part crop must have numeric crop bounds.');
    }
    if (!(cropBounds.width > 0 && cropBounds.height > 0)) {
      throw makeError('VALIDATION_FAILED', 'Crop width and height must be positive.');
    }
    const selectedRaw = entryRaw['selectedElementIds'] !== undefined ? entryRaw['selectedElementIds'] : entryRaw['selectedElements'] !== undefined ? entryRaw['selectedElements'] : entryRaw['elementIds'] !== undefined ? entryRaw['elementIds'] : entryRaw['selectedIds'];
    const selectedIds: string[] = [];
    if (selectedRaw !== undefined) {
      if (!Array.isArray(selectedRaw)) {
        throw makeError('VALIDATION_FAILED', 'Selected element identifiers must be an array.');
      }
      for (const item of selectedRaw) {
        if (typeof item === 'string' && item.trim() !== '') {
          selectedIds.push(item);
        } else if (isRecord(item)) {
          const itemId = item['elementId'] !== undefined ? item['elementId'] : item['id'];
          if (typeof itemId === 'string' && itemId.trim() !== '') selectedIds.push(itemId);
          else throw makeError('VALIDATION_FAILED', 'Selected elements must have identifiers.');
        } else {
          throw makeError('VALIDATION_FAILED', 'Selected elements must have identifiers.');
        }
      }
    }
    if (selectedIds.length > 0 && elementBounds.size > 0) {
      let allFound = true;
      for (const selectedId of selectedIds) {
        if (!elementBounds.has(selectedId)) allFound = false;
      }
      if (allFound) {
        let minX = Infinity;
        let minY = Infinity;
        let maxRight = -Infinity;
        let maxBottom = -Infinity;
        for (const selectedId of selectedIds) {
          const boundsForId = elementBounds.get(selectedId) as Bounds;
          if (boundsForId.x < minX) minX = boundsForId.x;
          if (boundsForId.y < minY) minY = boundsForId.y;
          if (boundsForId.x + boundsForId.width > maxRight) maxRight = boundsForId.x + boundsForId.width;
          if (boundsForId.y + boundsForId.height > maxBottom) maxBottom = boundsForId.y + boundsForId.height;
        }
        const tolerance = 0.001;
        if (Math.abs(minX - cropBounds.x) > tolerance || Math.abs(minY - cropBounds.y) > tolerance || Math.abs((maxRight - minX) - cropBounds.width) > tolerance || Math.abs((maxBottom - minY) - cropBounds.height) > tolerance) {
          throw makeError('VALIDATION_FAILED', 'Crop for part ' + String(partRaw) + ' is not the exact union of its selected elements.');
        }
      }
    }
  }
  return { 'part-crops': rawPartCrops };
}