import type {
  AgentAction,
  BridgeHealth,
  BridgeScreen,
  HealthResponse,
  PlanRequest,
  PlanResponse,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function readJson<T>(response: Response): Promise<T> {
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // The error below includes the status, which is enough to diagnose an HTML error page.
  }
  if (!response.ok) {
    const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const message =
      typeof record.message === 'string'
        ? record.message
        : typeof record.error === 'string'
          ? record.error
          : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, typeof record.error === 'string' ? record.error : 'request_failed');
  }
  if (data === null) throw new ApiError('The server returned an empty response.', response.status, 'empty_response');
  return data as T;
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health', { cache: 'no-store' });
  return readJson<HealthResponse>(response);
}

export async function planStep(body: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  const plan = await readJson<PlanResponse>(response);
  return {
    say: typeof plan.say === 'string' ? plan.say : '',
    actions: Array.isArray(plan.actions) ? plan.actions : [],
    overlays: Array.isArray(plan.overlays) ? plan.overlays : [],
    clearOverlays: plan.clearOverlays !== false,
    done: plan.done === true,
    source: plan.source === 'openai' ? 'openai' : 'local-demo',
  };
}

export async function getBridgeHealth(): Promise<BridgeHealth> {
  try {
    const response = await fetch('/api/bridge/health', { cache: 'no-store' });
    return await readJson<BridgeHealth>(response);
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.code, message: error.message };
    }
    return { ok: false, error: 'bridge_unreachable', message: 'Could not reach the local desktop bridge.' };
  }
}

export async function getBridgeScreen(signal?: AbortSignal): Promise<BridgeScreen> {
  const response = await fetch('/api/bridge/screen', { cache: 'no-store', signal });
  return readJson<BridgeScreen>(response);
}

export async function sendBridgeAction(action: AgentAction, signal?: AbortSignal): Promise<{ ok: boolean; message?: string }> {
  const response = await fetch('/api/bridge/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
    cache: 'no-store',
    signal,
  });
  const data = (await readJson<Record<string, unknown>>(response)) as { ok?: boolean; message?: string };
  return { ok: data.ok !== false, message: typeof data.message === 'string' ? data.message : undefined };
}
