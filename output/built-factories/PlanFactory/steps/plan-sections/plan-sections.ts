function makeError(code: string, detail: string): Error & { code: string } {
  const err = new Error(code + ': ' + detail) as Error & { code: string };
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (isRecord(value)) return Object.keys(value).length > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  return false;
}
function hasKey(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}
function pick(obj: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (hasKey(obj, name)) return obj[name];
  }
  return undefined;
}
function checkCollection(value: unknown, listKeys: string[], itemKeys: string[]): boolean {
  if (Array.isArray(value)) {
    if (value.length === 0) return false;
    return value.every((item) => {
      if (typeof item === 'string') return item.trim().length > 0;
      if (!isRecord(item) || Object.keys(item).length === 0) return false;
      return itemKeys.some((key) => hasValue(item[key]));
    });
  }
  if (isRecord(value)) {
    if (Object.keys(value).length === 0) return false;
    for (const key of listKeys) {
      if (hasKey(value, key)) return checkCollection(value[key], listKeys, itemKeys);
    }
    return true;
  }
  if (typeof value === 'string') return value.trim().length > 0;
  return false;
}
function checkSectionPlan(value: unknown): boolean {
  if (Array.isArray(value)) {
    if (value.length === 0) return false;
    return value.every((item) => {
      if (typeof item === 'string') return item.trim().length > 0;
      if (!isRecord(item) || Object.keys(item).length === 0) return false;
      return hasValue(item.id) || hasValue(item.name) || hasValue(item.title) || hasValue(item.type) || hasValue(item.elementIds) || hasValue(item.elements) || hasValue(item.purpose);
    });
  }
  if (isRecord(value)) {
    if (Object.keys(value).length === 0) return false;
    if (value.refused === true) return false;
    if (hasKey(value, 'sections')) return checkSectionPlan(value.sections);
    return true;
  }
  return false;
}
export async function executePlanSections(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) throw makeError('INVALID_INPUTS', 'input must be an object with element-inventory and layout-crops');
  const elementInventory = pick(input, ['element-inventory', 'elementInventory', 'element_inventory']);
  const layoutCrops = pick(input, ['layout-crops', 'layoutCrops', 'layout_crops']);
  if (!checkCollection(elementInventory, ['elements', 'inventory', 'items'], ['id', 'tag', 'type', 'role', 'text', 'name', 'title'])) throw makeError('INVALID_INPUTS', 'element-inventory is missing or empty');
  if (!checkCollection(layoutCrops, ['crops', 'images', 'items'], ['id', 'bbox', 'description', 'url', 'src', 'name', 'title', 'text'])) throw makeError('INVALID_INPUTS', 'layout-crops is missing or empty');
  const facts: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key !== '$model') facts[key] = input[key];
  }
  const prompt = 'Plan the main sections of the page from the element inventory and layout crops. Group elements from element-inventory into coherent sections following layout-crops regions and reading order. Return an object with section-plan as a non-empty array of sections, each with id, name, purpose, and elementIds referencing element inventory ids.';
  const reply: unknown = await deps.model({ prompt: prompt, facts: facts });
  if (!isRecord(reply)) throw makeError('VALIDATION_FAILED', 'model reply must be an object');
  const status = typeof reply.status === 'string' ? reply.status.toLowerCase() : '';
  const action = typeof reply.action === 'string' ? reply.action.toLowerCase() : '';
  if (reply.refused === true || status === 'refused' || status === 'refused-action' || action === 'refused' || action === 'refused-action' || hasValue(reply.refusal) || hasValue(reply.error)) throw makeError('VALIDATION_FAILED', 'model refused to plan sections');
  if (!hasKey(reply, 'section-plan') && !hasKey(reply, 'sectionPlan')) throw makeError('VALIDATION_FAILED', 'model reply is missing section-plan');
  const sectionPlan = hasKey(reply, 'section-plan') ? reply['section-plan'] : reply.sectionPlan;
  if (!checkSectionPlan(sectionPlan)) throw makeError('VALIDATION_FAILED', 'section-plan must be a non-empty array or object of sections');
  return { 'section-plan': sectionPlan };
}
