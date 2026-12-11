function fail(code: string, message: string): never {
  const error = new Error(code + ': ' + message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function statusText(record: Record<string, unknown>): string {
  const keys: string[] = ['status', 'overall', 'verdict', 'result', 'outcome'];
  for (const key of keys) {
    const value: unknown = record[key];
    if (typeof value === 'string' && value.trim() !== '') {
      return value.trim().toLowerCase();
    }
  }
  return '';
}
export async function executeAiVisionReview(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('INVALID_REQUEST', 'input must be an object');
  }
  const renderedArtboards: unknown = input['rendered-artboards'];
  const structuralProblems: unknown = input['structural-problems'];
  if (!Array.isArray(renderedArtboards)) {
    fail('INVALID_REQUEST', 'rendered-artboards must be an array');
  }
  if (!Array.isArray(structuralProblems)) {
    fail('INVALID_REQUEST', 'structural-problems must be an array');
  }
  if (renderedArtboards.length === 0) {
    fail('PREFLIGHT_FAILED', 'rendered-artboards must contain at least one rendered artboard');
  }
  for (const artboard of renderedArtboards) {
    if (!isRecord(artboard)) {
      fail('INVALID_REQUEST', 'each rendered artboard must be an object');
    }
  }
  const reply: unknown = await deps.model({
    prompt: 'Perform an AI vision review of all rendered artboard PNG images as part of the self-check. Inspect each artboard for layout, spacing, alignment, typography, contrast, overflow, clipping, touch-target sizing, and consistency with the requested page brief and shared shell. Take the structural problems into account and include any related visual consequence in the report. Return a structured reply containing self-check-report as an object with status clean or failed, passed boolean, summary, artboards-reviewed count, per-artboard results, and an issues list. Use status clean and passed true only when no visual issues are found.',
    facts: {
      'rendered-artboards': renderedArtboards,
      'structural-problems': structuralProblems
    }
  });
  if (!isRecord(reply)) {
    fail('INVALID_REQUEST', 'model reply must be an object containing self-check-report');
  }
  const replyStatus: string = statusText(reply);
  const replyError: unknown = reply['error'];
  if (reply['refused'] === true || replyStatus === 'refused' || (typeof replyError === 'string' && replyError.trim() !== '')) {
    fail('PREFLIGHT_FAILED', 'model refused the AI vision review');
  }
  if (!('self-check-report' in reply)) {
    fail('INVALID_REQUEST', 'model reply must contain self-check-report');
  }
  const report: unknown = reply['self-check-report'];
  if (!isRecord(report)) {
    fail('INVALID_REQUEST', 'self-check-report must be an object');
  }
  if (Object.keys(report).length === 0) {
    fail('INVALID_REQUEST', 'self-check-report must not be empty');
  }
  const reportStatus: string = statusText(report);
  if (report['refused'] === true || reportStatus === 'refused') {
    fail('PREFLIGHT_FAILED', 'model refused the AI vision review');
  }
  return { 'self-check-report': report };
}