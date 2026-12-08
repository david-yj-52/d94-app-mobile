// d94-web lib/api/interfaceTests.ts 의 모바일 포팅
import { api, type ApiResponse } from '../../shared/api';
import type { CallResult, InterfaceTestItem, ItemBody, Method } from './logic';

const BASE = '/v1/interface-tests';

export async function getItems(): Promise<InterfaceTestItem[]> {
  const res = await api.get<ApiResponse<InterfaceTestItem[]>>(BASE);
  return res.data.data;
}

export async function sendPumpCommand(action: 'ON' | 'OFF'): Promise<void> {
  await api.post('/v1/smartfarm/pumps/PUMP1/command', { action });
}

let seq = 0;

/** 통신 확인용: 4xx·5xx 도 throw 하지 않고 결과로 돌려준다 (validateStatus 전부 통과 → 401 이어도 refresh 안 함) */
export async function callInterfaceTest(method: Method, itemId: string | undefined, body: ItemBody | undefined): Promise<CallResult> {
  const path = itemId ? `${BASE}/${encodeURIComponent(itemId)}` : BASE;
  const started = performance.now();
  const base = { id: ++seq, method, path, requestBody: body, calledAt: new Date().toISOString() };
  try {
    const res = await api.request({ method, url: path, data: body, validateStatus: () => true });
    return {
      ...base,
      status: res.status,
      durationMs: Math.round(performance.now() - started),
      traceId: res.headers['x-trace-id'],
      responseBody: res.data === '' ? undefined : res.data,
    };
  } catch (error) {
    return {
      ...base,
      status: 0,
      durationMs: Math.round(performance.now() - started),
      responseBody: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}
