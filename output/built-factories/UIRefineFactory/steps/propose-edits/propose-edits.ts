function schemaError(): Error {
  const err = new Error('E_MODEL_SCHEMA') as Error & { code: string };
  err.code = 'E_MODEL_SCHEMA';
  return err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export async function executeProposeEdits(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const brief = input['refine-brief'];
  if (!isRecord(brief)) {
    throw schemaError();
  }
  const kind = brief['kind'];
  const parts = brief['parts'];
  if (!Array.isArray(parts) || parts.length === 0) {
    return { 'proposed-edits': { kind, styles: [], markup: [] } };
  }
  const prompt = [
    'Propose edits that bring the attached difference pictures closer to the approved prototype.',
    'Use the refine-brief in facts: its parts list files, listed selectors, listed declarations, and listed markup; its pictures are the difference pictures to improve; its tried list contains edits already tried.',
    'For kind style, return styles as edits {file, selector, property, before, after} that change a listed declaration (before is its exact present value) or add a property to a listed selector (before is an empty string).',
    'For kind markup, also return markup as edits {file, before, after} where before is exact text that occurs once in the listed markup.',
    'Styles are {file, selector, property, before, after}. Markup edits are {file, before, after}.',
    'Constraints:',
    '- at most 48 edits',
    '- favour existing design tokens',
    '- never repeat an edit from tried',
    '- never touch script code',
    '- never hide elements (no zero size, opacity or scale, no clipping) or use display, visibility or position',
    '- never change visible text',
    '- never add {...} expressions, style attributes or new src, href or srcset addresses',
    '- never invent content',
    '- return empty arrays when nothing safe is left',
    'Return only the proposed-edits object with styles and markup arrays.'
  ].join('\n');
  const reply = await deps.model({ prompt, facts: { 'refine-brief': brief } });
  if (!isRecord(reply)) {
    throw schemaError();
  }
  const edits = reply['proposed-edits'];
  if (!isRecord(edits)) {
    throw schemaError();
  }
  const stylesRaw = edits['styles'];
  const markupRaw = edits['markup'];
  if (stylesRaw !== undefined && !Array.isArray(stylesRaw)) {
    throw schemaError();
  }
  if (markupRaw !== undefined && !Array.isArray(markupRaw)) {
    throw schemaError();
  }
  const styles = stylesRaw === undefined ? [] : stylesRaw;
  let markup = markupRaw === undefined ? [] : markupRaw;
  if (kind === 'style') {
    markup = [];
  }
  return { 'proposed-edits': { kind, styles, markup } };
}
