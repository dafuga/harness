export async function executeAssembleComputerCards(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const declared = ['COMPUTER_OFFLINE', 'PAUSE_NOT_DELIVERED', 'UNAUTHORIZED_SCOPED_ACCESS'];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw makeError('UNAUTHORIZED_SCOPED_ACCESS', 'Missing input for AssembleComputerCards');
  }
  const actions = input['$actions'];
  if (Array.isArray(actions)) {
    for (const action of actions) {
      if (action && typeof action === 'object' && !Array.isArray(action)) {
        const a = action as Record<string, unknown>;
        const explicitCode = String(a['code'] ?? '').toUpperCase();
        const errValue = a['error'] ?? a['fatal'] ?? a['failure'];
        const flagged = a['fatal'] === true || a['status'] === 'error' || a['status'] === 'failed' || a['type'] === 'error' || Boolean(errValue);
        if (flagged) {
          const text = String(errValue ?? a['message'] ?? explicitCode ?? '').toLowerCase();
          if (declared.includes(explicitCode)) {
            throw makeError(explicitCode, String(a['message'] ?? errValue ?? explicitCode));
          }
          if (text.includes('pause')) {
            throw makeError('PAUSE_NOT_DELIVERED', 'Pause was not delivered');
          }
          if (text.includes('unauthorized') || text.includes('scope') || text.includes('access')) {
            throw makeError('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was denied');
          }
          throw makeError('COMPUTER_OFFLINE', text || 'Computer is offline');
        }
      }
    }
  }
  if (input['pauseDelivered'] === false || input['pauseNotDelivered'] === true || input['pause-not-delivered'] === true) {
    throw makeError('PAUSE_NOT_DELIVERED', 'Pause was not delivered');
  }
  const computersRaw = input['computers'];
  if (computersRaw === undefined || computersRaw === null) {
    throw makeError('UNAUTHORIZED_SCOPED_ACCESS', 'Missing input: computers');
  }
  let list: unknown[] = [];
  if (Array.isArray(computersRaw)) {
    list = computersRaw;
  } else if (typeof computersRaw === 'object') {
    const obj = computersRaw as Record<string, unknown>;
    const singleKeys = ['id', 'computerId', 'hostname', 'hostName', 'name', 'status', 'state', 'scopedRecord', 'scoped-record', 'scoped', 'record', 'computer'];
    const looksSingle = singleKeys.some((k) => k in obj);
    if (looksSingle) {
      list = [obj];
    } else {
      list = Object.values(obj);
    }
  } else if (typeof computersRaw === 'string' && computersRaw.length > 0) {
    list = [computersRaw];
  } else {
    throw makeError('COMPUTER_OFFLINE', 'Computers input is not a usable collection');
  }
  const readScoped = (src: Record<string, unknown>): unknown => {
    return src['scopedRecord'] ?? src['scoped-record'] ?? src['scoped_record'] ?? src['scoped'] ?? src['record'];
  };
  const cards: Record<string, unknown>[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const entry = list[index];
    if (entry === null || entry === undefined) {
      throw makeError('COMPUTER_OFFLINE', 'Computer at index ' + index + ' is offline');
    }
    let computerBody: Record<string, unknown>;
    let wrapper: Record<string, unknown> | null = null;
    if (typeof entry === 'string' || typeof entry === 'number') {
      computerBody = { id: String(entry), name: String(entry), status: 'online' };
    } else if (typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const nested = obj['computer'];
      if (nested && typeof nested === 'object' && !Array.isArray(nested) && (readScoped(obj) !== undefined || Object.keys(obj).length <= 3)) {
        wrapper = obj;
        computerBody = nested as Record<string, unknown>;
      } else {
        computerBody = obj;
      }
    } else {
      throw makeError('COMPUTER_OFFLINE', 'Computer at index ' + index + ' is offline');
    }
    if (computerBody['pauseDelivered'] === false || computerBody['pauseNotDelivered'] === true) {
      throw makeError('PAUSE_NOT_DELIVERED', 'Pause was not delivered');
    }
    const statusText = String(computerBody['status'] ?? computerBody['state'] ?? computerBody['health'] ?? '').toLowerCase();
    if (statusText === 'offline' || statusText === 'unreachable' || statusText === 'down' || computerBody['online'] === false || computerBody['isOnline'] === false || computerBody['offline'] === true) {
      throw makeError('COMPUTER_OFFLINE', 'Computer is offline');
    }
    let scoped: unknown = readScoped(computerBody);
    if (scoped === undefined && wrapper) {
      scoped = readScoped(wrapper);
    }
    if (scoped === undefined && wrapper && wrapper['scope'] !== undefined) {
      scoped = wrapper['scope'];
    }
    const accessText = String(computerBody['scopedAccess'] ?? computerBody['access'] ?? (wrapper ? wrapper['scopedAccess'] ?? '' : '')).toLowerCase();
    if (accessText === 'denied' || accessText === 'unauthorized' || accessText === 'forbidden') {
      throw makeError('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was denied');
    }
    if (scoped && typeof scoped === 'object' && !Array.isArray(scoped)) {
      const scopedObj = scoped as Record<string, unknown>;
      const scopedAccess = String(scopedObj['access'] ?? scopedObj['scopedAccess'] ?? '').toLowerCase();
      if (scopedObj['authorized'] === false || scopedAccess === 'denied' || scopedAccess === 'unauthorized' || scopedAccess === 'forbidden') {
        throw makeError('UNAUTHORIZED_SCOPED_ACCESS', 'Scoped access was denied');
      }
    }
    const computerId = computerBody['id'] ?? computerBody['computerId'] ?? computerBody['computer-id'] ?? 'computer-' + (index + 1);
    const displayName = computerBody['name'] ?? computerBody['hostname'] ?? computerBody['hostName'] ?? computerBody['label'] ?? computerId;
    const hostname = computerBody['hostname'] ?? computerBody['hostName'] ?? displayName;
    const scopedRecord: unknown = scoped === undefined ? null : scoped;
    const card: Record<string, unknown> = {
      ...computerBody,
      id: computerId,
      computerId: computerId,
      name: displayName,
      hostname: hostname,
      status: computerBody['status'] ?? computerBody['state'] ?? 'online',
      computer: computerBody,
      scopedRecord: scopedRecord,
      'scoped-record': scopedRecord,
    };
    cards.push(card);
  }
  return { 'computer-cards': cards };
}