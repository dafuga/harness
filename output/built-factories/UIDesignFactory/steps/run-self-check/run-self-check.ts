export async function executeRunSelfCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
function fail(code: string, message: string): never { const err: any = new Error(message); err.code = code; throw err; }
function asRecord(v: unknown): Record<string, unknown> | null { return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null; }
function normKey(k: string): string { return k.toLowerCase().replace(/[-_\s]/g, ''); }
function pickFrom(rec: Record<string, unknown>, names: string[]): unknown {
for (const n of names) { if (Object.prototype.hasOwnProperty.call(rec, n)) return rec[n]; }
const wanted = names.map((n) => normKey(n));
for (const k of Object.keys(rec)) { if (wanted.indexOf(normKey(k)) !== -1) return rec[k]; }
return undefined;
}
function toNumber(v: unknown): number | null {
if (typeof v === 'number' && Number.isFinite(v)) return v;
if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); return Number.isFinite(n) ? n : null; }
return null;
}
if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_REQUEST', 'Input must be an object with all needed inputs.');
const control: Record<string, unknown> = {};
for (const k of Object.keys(input)) control[normKey(k)] = input[k];
for (const nn of ['options', 'meta', 'context', 'config', 'settings', 'deps']) {
const nv = asRecord(pickFrom(input, [nn]));
if (nv) { for (const k of Object.keys(nv)) { const nk = normKey(k); if (!Object.prototype.hasOwnProperty.call(control, nk)) control[nk] = nv[k]; } }
}
function ctrl(names: string[]): unknown { for (const n of names) { const nk = normKey(n); if (Object.prototype.hasOwnProperty.call(control, nk)) return control[nk]; } return undefined; }
function ctrlNum(names: string[]): number | null { return toNumber(ctrl(names)); }
function ctrlTrue(names: string[]): boolean { const v = ctrl(names); return v === true || (typeof v === 'string' && v.toLowerCase() === 'true'); }
const refusePaid = ctrlTrue(['refusePaidCalls', 'refusePaidCall', 'forbidPaidCalls', 'noPaidCalls']);
const mockRaw = ctrl(['mockMode', 'mode', 'environment', 'executionMode', 'runMode']);
const mockText = typeof mockRaw === 'string' ? mockRaw.toLowerCase() : '';
const isMock = ctrlTrue(['mock', 'isMock', 'localFake']) || mockText.indexOf('mock') !== -1 || mockText.indexOf('local-fake') !== -1 || mockText.indexOf('localfake') !== -1;
let paidIndicator = false;
for (const pn of ['paidCall', 'paidCalls', 'isPaidCall', 'isPaid', 'paid', 'billable', 'paidModelCall', 'paidCallAttempted', 'attemptPaidCall', 'paidRequest', 'paidAttempt', 'willCallPaid']) { if (ctrlTrue([pn])) paidIndicator = true; }
const paidCount = ctrlNum(['paidCallCount', 'paidCallsCount']);
if (paidCount !== null && paidCount > 0) paidIndicator = true;
if (refusePaid || (isMock && paidIndicator)) fail('PAID_CALL_REFUSED_IN_MOCK', 'Paid calls are refused in local-fake mock mode.');
const budgetObj = asRecord(ctrl(['budget']));
let cap = ctrlNum(['budgetCapUsd', 'budgetCap', 'budgetLimitUsd', 'budgetLimit', 'maxBudgetUsd', 'spendCapUsd']);
let remaining = ctrlNum(['budgetRemainingUsd', 'remainingBudgetUsd', 'budgetRemaining', 'remainingBudget']);
let estCost = ctrlNum(['estimatedCostUsd', 'estimatedCost', 'projectedCostUsd', 'expectedCostUsd', 'costUsd', 'estimatedSpendUsd']);
if (budgetObj) {
if (cap === null) cap = toNumber(pickFrom(budgetObj, ['capUsd', 'cap', 'limitUsd', 'limit', 'budgetCapUsd']));
if (remaining === null) remaining = toNumber(pickFrom(budgetObj, ['remainingUsd', 'remaining']));
if (estCost === null) estCost = toNumber(pickFrom(budgetObj, ['estimatedCostUsd', 'estimatedCost', 'estimatedUsd', 'costUsd']));
}
if (ctrlTrue(['budgetCapHit', 'budgetExceeded', 'budgetCapExceeded', 'overBudget'])) fail('BUDGET_CAP_HIT', 'Budget cap hit.');
if (cap !== null && estCost !== null && estCost > cap) fail('BUDGET_CAP_HIT', 'Estimated cost exceeds budget cap.');
if (remaining !== null && estCost !== null && estCost > remaining) fail('BUDGET_CAP_HIT', 'Estimated cost exceeds remaining budget.');
const preflightVal = ctrl(['preflight']);
const preflightStatusRaw = ctrl(['preflightStatus', 'preflightState']);
let preflightFailed = false;
if (ctrlTrue(['preflightFailed', 'preflightFailure'])) preflightFailed = true;
if (ctrl(['preflightPassed', 'preflightOk', 'preflightSuccess']) === false) preflightFailed = true;
if (preflightVal === false) preflightFailed = true;
if (typeof preflightVal === 'string') { const t = preflightVal.toLowerCase(); if (t === 'failed' || t === 'fail' || t === 'error' || t === 'not-passed' || t === 'notpassed') preflightFailed = true; }
if (typeof preflightStatusRaw === 'string') { const t = preflightStatusRaw.toLowerCase(); if (t === 'failed' || t === 'fail' || t === 'error') preflightFailed = true; }
const preflightObj = asRecord(preflightVal);
if (preflightObj) {
if (pickFrom(preflightObj, ['passed', 'ok', 'success']) === false) preflightFailed = true;
const pst = pickFrom(preflightObj, ['status', 'state']);
if (typeof pst === 'string' && ['failed', 'fail', 'error'].indexOf(pst.toLowerCase()) !== -1) preflightFailed = true;
}
if (preflightFailed) fail('PREFLIGHT_FAILED', 'Preflight checks failed.');
const desktopArtboard = pickFrom(input, ['desktop-artboard', 'desktopArtboard']);
const tabletArtboard = pickFrom(input, ['tablet-artboard', 'tabletArtboard']);
const phoneArtboard = pickFrom(input, ['phone-artboard', 'phoneArtboard']);
const desktopHtml = pickFrom(input, ['desktop-html', 'desktopHtml']);
const tabletHtml = pickFrom(input, ['tablet-html', 'tabletHtml']);
const phoneHtml = pickFrom(input, ['phone-html', 'phoneHtml']);
const sharedBrowser = pickFrom(input, ['shared-browser', 'sharedBrowser']);
const missing: string[] = [];
function checkMissing(value: unknown, name: string): void { if (value === undefined || value === null) missing.push(name); }
checkMissing(desktopArtboard, 'desktop-artboard');
checkMissing(tabletArtboard, 'tablet-artboard');
checkMissing(phoneArtboard, 'phone-artboard');
checkMissing(desktopHtml, 'desktop-html');
checkMissing(tabletHtml, 'tablet-html');
checkMissing(phoneHtml, 'phone-html');
checkMissing(sharedBrowser, 'shared-browser');
if (missing.length > 0) fail('INVALID_REQUEST', 'Missing inputs: ' + missing.join(', '));
const problems: Array<Record<string, string>> = [];
function addProblem(device: string, field: string, code: string, message: string): void { problems.push({ device: device, field: field, code: code, message: message, severity: 'error' }); }
function collectExplicit(rec: Record<string, unknown>, device: string, field: string): void {
const keys = ['problems', 'issues', 'errors', 'structuralProblems', 'structural-problems', 'designProblems', 'design-list-problems', 'designListProblems', 'validationProblems', 'checkProblems'];
for (const k of keys) {
const v = pickFrom(rec, [k]);
if (Array.isArray(v)) {
for (const item of v) {
if (typeof item === 'string') { addProblem(device, field, 'EXPLICIT_PROBLEM', item.trim() !== '' ? item : 'Empty problem entry.'); }
else { const ir = asRecord(item); if (ir) { const mv = pickFrom(ir, ['message', 'msg', 'description', 'text', 'detail', 'code']); addProblem(device, field, 'EXPLICIT_PROBLEM', typeof mv === 'string' && mv.trim() !== '' ? mv : 'Unnamed structural problem.'); } else if (item !== null && item !== undefined) { addProblem(device, field, 'EXPLICIT_PROBLEM', String(item)); } }
}
}
}
if (pickFrom(rec, ['valid']) === false) addProblem(device, field, 'INVALID_RECORD', 'Record is marked invalid.');
if (pickFrom(rec, ['ok']) === false) addProblem(device, field, 'INVALID_RECORD', 'Record is marked not ok.');
const st = pickFrom(rec, ['status', 'state']);
if (typeof st === 'string') { const lt = st.toLowerCase(); if (lt === 'failed' || lt === 'error' || lt === 'invalid') addProblem(device, field, 'INVALID_RECORD', 'Record status is ' + st + '.'); }
}
function extractAttr(text: string, attr: string): string | null {
const lower = text.toLowerCase();
const needle = attr.toLowerCase();
const idx = lower.indexOf(needle);
if (idx === -1) return null;
let i = idx + needle.length;
while (i < text.length) { const c = text.charCodeAt(i); if (c === 32 || c === 9 || c === 10 || c === 13 || c === 61) { i++; } else { break; } }
if (i >= text.length) return null;
const q = text.charCodeAt(i);
if (q === 34 || q === 39) { const start = i + 1; let j = start; while (j < text.length && text.charCodeAt(j) !== q) { j++; } return j > start ? text.slice(start, j) : ''; }
const start2 = i;
let j2 = i;
while (j2 < text.length) { const c2 = text.charCodeAt(j2); if (c2 === 32 || c2 === 9 || c2 === 10 || c2 === 13 || c2 === 62 || c2 === 47) { break; } j2++; }
return j2 > start2 ? text.slice(start2, j2) : '';
}
if (typeof sharedBrowser === 'string' && sharedBrowser.trim() === '') addProblem('shared', 'shared-browser', 'EMPTY_SHARED_BROWSER', 'Shared browser reference is empty.');
else if (sharedBrowser === false) addProblem('shared', 'shared-browser', 'INVALID_SHARED_BROWSER', 'Shared browser must be present.');
const deviceNames = ['desktop', 'tablet', 'phone'];
const artboardValues = [desktopArtboard, tabletArtboard, phoneArtboard];
const htmlValues = [desktopHtml, tabletHtml, phoneHtml];
const renderInfos: Array<Record<string, unknown>> = [];
for (let d = 0; d < 3; d++) {
const device = deviceNames[d];
const artVal = artboardValues[d];
const htmlVal = htmlValues[d];
let artboardId = device + '-artboard';
let explicitId: string | null = null;
let widthNum: number | null = null;
let heightNum: number | null = null;
if (typeof artVal === 'string') {
if (artVal.trim() === '') { addProblem(device, 'artboard', 'EMPTY_ARTBOARD', 'Artboard reference is empty.'); } else { artboardId = artVal.trim(); explicitId = artboardId; }
} else if (Array.isArray(artVal) || typeof artVal !== 'object' || artVal === null) {
addProblem(device, 'artboard', 'INVALID_ARTBOARD', 'Artboard must be an object or a reference string.');
} else {
const rec = artVal as Record<string, unknown>;
const idRaw = pickFrom(rec, ['id', 'artboardId', 'artboard-id']);
if (typeof idRaw === 'string' && idRaw.trim() !== '') { explicitId = idRaw.trim(); artboardId = explicitId; }
else if (typeof idRaw === 'number' && Number.isFinite(idRaw)) { explicitId = String(idRaw); artboardId = explicitId; }
else if (Object.prototype.hasOwnProperty.call(rec, 'id') || Object.prototype.hasOwnProperty.call(rec, 'artboardId')) { addProblem(device, 'artboard.id', 'MISSING_ARTBOARD_ID', 'Artboard id is empty.'); }
collectExplicit(rec, device, 'artboard');
let wRaw = pickFrom(rec, ['width', 'w']);
let hRaw = pickFrom(rec, ['height', 'h']);
if (wRaw === undefined || hRaw === undefined) {
const nested = asRecord(pickFrom(rec, ['size', 'viewport', 'frame', 'dimensions']));
if (nested) { if (wRaw === undefined) wRaw = pickFrom(nested, ['width', 'w']); if (hRaw === undefined) hRaw = pickFrom(nested, ['height', 'h']); }
}
if (wRaw !== undefined) { widthNum = toNumber(wRaw); if (widthNum === null || widthNum <= 0) addProblem(device, 'artboard.width', 'INVALID_DIMENSIONS', 'Artboard width must be a positive number.'); }
if (hRaw !== undefined) { heightNum = toNumber(hRaw); if (heightNum === null || heightNum <= 0) addProblem(device, 'artboard.height', 'INVALID_DIMENSIONS', 'Artboard height must be a positive number.'); }
const elems = pickFrom(rec, ['elements', 'components', 'layers', 'items', 'designList', 'design-list', 'nodes']);
if (Array.isArray(elems)) {
const seenElemIds: Record<string, boolean> = {};
for (let ei = 0; ei < elems.length; ei++) {
const el = elems[ei];
const field = 'artboard.elements[' + ei + ']';
if (el === null || el === undefined) { addProblem(device, field, 'EMPTY_ELEMENT', 'Element is empty.'); }
else if (typeof el === 'string') { if (el.trim() === '') addProblem(device, field, 'EMPTY_ELEMENT', 'Element is empty.'); }
else if (Array.isArray(el)) { addProblem(device, field, 'INVALID_ELEMENT', 'Element must be an object or a string.'); }
else if (typeof el === 'object') {
const er = el as Record<string, unknown>;
if (Object.keys(er).length === 0) { addProblem(device, field, 'EMPTY_ELEMENT', 'Element is empty.'); }
else {
collectExplicit(er, device, field);
const ew = pickFrom(er, ['width', 'w']);
if (ew !== undefined) { const wn = toNumber(ew); if (wn === null || wn <= 0) addProblem(device, field + '.width', 'INVALID_DIMENSIONS', 'Element width must be a positive number.'); }
const eh = pickFrom(er, ['height', 'h']);
if (eh !== undefined) { const hn = toNumber(eh); if (hn === null || hn <= 0) addProblem(device, field + '.height', 'INVALID_DIMENSIONS', 'Element height must be a positive number.'); }
if (Object.prototype.hasOwnProperty.call(er, 'id')) { const eid = er['id']; if (eid === null || eid === undefined || (typeof eid === 'string' && eid.trim() === '')) addProblem(device, field + '.id', 'MISSING_ELEMENT_ID', 'Element id is empty.'); }
if (Object.prototype.hasOwnProperty.call(er, 'type')) { const et = er['type']; if (et === null || et === undefined || (typeof et === 'string' && et.trim() === '')) addProblem(device, field + '.type', 'MISSING_ELEMENT_TYPE', 'Element type is empty.'); }
const eid2 = pickFrom(er, ['id', 'elementId']);
if (typeof eid2 === 'string' && eid2.trim() !== '') { const t2 = eid2.trim(); if (seenElemIds[t2]) addProblem(device, field + '.id', 'DUPLICATE_ELEMENT_ID', 'Element id is duplicated within the artboard.'); else seenElemIds[t2] = true; }
else if (typeof eid2 === 'number' && Number.isFinite(eid2)) { const t3 = String(eid2); if (seenElemIds[t3]) addProblem(device, field + '.id', 'DUPLICATE_ELEMENT_ID', 'Element id is duplicated within the artboard.'); else seenElemIds[t3] = true; }
}
} else { addProblem(device, field, 'INVALID_ELEMENT', 'Element must be an object or a string.'); }
}
}
}
let htmlString = '';
let htmlIsReference = false;
if (typeof htmlVal === 'string') { htmlString = htmlVal; if (htmlVal.trim() === '') addProblem(device, 'html', 'EMPTY_HTML', 'HTML is empty.'); }
else if (Array.isArray(htmlVal) || typeof htmlVal !== 'object' || htmlVal === null) { addProblem(device, 'html', 'INVALID_HTML', 'HTML must be a string or an object with html content.'); }
else {
const hr = htmlVal as Record<string, unknown>;
collectExplicit(hr, device, 'html');
const contentRaw = pickFrom(hr, ['content', 'html', 'markup', 'source', 'text', 'document', 'body']);
if (typeof contentRaw === 'string') { htmlString = contentRaw; if (contentRaw.trim() === '') addProblem(device, 'html', 'EMPTY_HTML', 'HTML is empty.'); }
else if (Object.keys(hr).length === 0) { addProblem(device, 'html', 'EMPTY_HTML', 'HTML is empty.'); }
else { htmlIsReference = true; }
}
if (htmlString.trim() !== '') {
const lower = htmlString.toLowerCase();
if (lower.indexOf('<html') !== -1 && lower.indexOf('</html>') === -1) addProblem(device, 'html', 'UNCLOSED_HTML', 'HTML document is missing closing html tag.');
if (lower.indexOf('<body') !== -1 && lower.indexOf('</body>') === -1) addProblem(device, 'html', 'UNCLOSED_BODY', 'HTML document is missing closing body tag.');
if (lower.indexOf('<head') !== -1 && lower.indexOf('</head>') === -1) addProblem(device, 'html', 'UNCLOSED_HEAD', 'HTML document is missing closing head tag.');
const devAttr = extractAttr(htmlString, 'data-device');
if (devAttr !== null && devAttr.trim() !== '' && devAttr.trim().toLowerCase() !== device) addProblem(device, 'html', 'DEVICE_REFERENCE_MISMATCH', 'HTML data-device does not match artboard device.');
const artAttr = extractAttr(htmlString, 'data-artboard-id');
if (artAttr !== null && artAttr.trim() !== '' && explicitId !== null && artAttr.trim() !== explicitId) addProblem(device, 'html', 'REFERENCE_MISMATCH', 'HTML artboard reference does not match artboard id.');
}
renderInfos.push({ device: device, artboardId: artboardId, explicitId: explicitId, width: widthNum, height: heightNum, htmlLength: htmlString.length, htmlIsReference: htmlIsReference });
}
const seenIds: Record<string, string> = {};
for (const info of renderInfos) {
const dev = String(info['device']);
const exp = info['explicitId'];
if (typeof exp === 'string' && exp.trim() !== '') { if (Object.prototype.hasOwnProperty.call(seenIds, exp)) addProblem(dev, 'artboard.id', 'DUPLICATE_ARTBOARD_ID', 'Artboard id is used by more than one device.'); else seenIds[exp] = dev; }
}
let prevWidth: number | null = null;
for (const info of renderInfos) {
const dev = String(info['device']);
const wVal = info['width'];
const wNum = typeof wVal === 'number' ? wVal : null;
if (wNum !== null && prevWidth !== null && wNum > prevWidth) addProblem(dev, 'artboard.width', 'DIMENSION_ORDER', 'Artboard widths must not increase from desktop to tablet to phone.');
if (wNum !== null) prevWidth = wNum;
}
const themes = ['light', 'dark'];
const problemDevices: Record<string, boolean> = {};
for (const p of problems) problemDevices[p['device']] = true;
const rendered: Array<Record<string, unknown>> = [];
for (const info of renderInfos) {
const dev = String(info['device']);
const aid = String(info['artboardId']);
for (const theme of themes) { rendered.push({ device: dev, theme: theme, artboardId: aid, renderId: dev + '-' + theme + '-' + aid, shellReference: dev + '-' + theme + '-shell', width: info['width'], height: info['height'], htmlLength: info['htmlLength'], status: problemDevices[dev] ? 'rendered-with-problems' : 'rendered' }); }
}
const policyRaw = ctrl(['failurePolicy', 'onFailure', 'onError', 'errorPolicy', 'failureMode']);
const policyText = typeof policyRaw === 'string' ? policyRaw.toLowerCase() : '';
let continueMode = policyText.indexOf('continue') !== -1 || policyText === 'ignore' || policyText === 'skip' || policyText.indexOf('non-blocking') !== -1 || policyText.indexOf('nonblocking') !== -1 || policyText === 'report-only' || policyText === 'reportonly';
if (ctrlTrue(['continueOnError', 'continueOnFailure', 'nonBlocking', 'continueDespiteProblems'])) continueMode = true;
let abortMode = policyText.indexOf('abort') !== -1 || policyText.indexOf('throw') !== -1 || policyText.indexOf('strict') !== -1 || policyText === 'halt' || policyText === 'stop' || policyText === 'enforce';
if (ctrlTrue(['throwOnProblems', 'throwOnProblem', 'failOnProblems', 'failOnProblem', 'strictMode', 'throwOnStructuralProblems', 'enforceCleanSelfCheck'])) abortMode = true;
if (problems.length > 0 && (!continueMode || abortMode)) { const err: any = new Error('Self-check found ' + problems.length + ' structural problem(s).'); err.code = 'SELF_CHECK_NOT_CLEAN'; err['structural-problems'] = problems; err.problems = problems; err['rendered-artboards'] = rendered; throw err; }
return { 'rendered-artboards': rendered, 'structural-problems': problems };
}