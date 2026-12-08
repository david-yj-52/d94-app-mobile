// d94-web types/interfaceTest.ts · InterfaceRequestPanel 의 모바일 포팅 (순수 로직 — node 로 체크)

export interface InterfaceTestItem {
  id: string;
  name: string;
  content: string | null;
  status: string;
  lastEvent: string;
  createdAt: string;
  modifiedAt: string;
}

/** POST·PUT 은 name 필수, PATCH 는 보낸 필드만 반영 */
export interface ItemBody {
  name?: string;
  content?: string;
  status?: string;
}

export type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface Form {
  itemId: string;
  name: string;
  content: string;
  status: string;
}

export interface CallResult {
  id: number;
  method: Method;
  path: string;
  requestBody?: ItemBody;
  /** 0 = 응답을 받지 못함 */
  status: number;
  durationMs: number;
  traceId?: string;
  responseBody?: unknown;
  calledAt: string;
}

export const ACTIONS: { method: Method; needsId: boolean; label: string }[] = [
  { method: 'GET', needsId: false, label: '목록 조회' },
  { method: 'GET', needsId: true, label: '단건 조회' },
  { method: 'HEAD', needsId: true, label: '존재 확인' },
  { method: 'POST', needsId: false, label: '생성' },
  { method: 'PUT', needsId: true, label: '전체 수정' },
  { method: 'PATCH', needsId: true, label: '부분 수정' },
  { method: 'DELETE', needsId: true, label: '삭제' },
];

/** 메서드별 본문: POST·PUT 은 폼 전체, PATCH 는 값이 있는 필드만 */
export function buildBody(method: Method, form: Form): ItemBody | undefined {
  if (method === 'POST' || method === 'PUT') {
    return { name: form.name, content: form.content || undefined, status: form.status || undefined };
  }
  if (method === 'PATCH') {
    const body: ItemBody = {};
    if (form.name) body.name = form.name;
    if (form.content) body.content = form.content;
    if (form.status) body.status = form.status;
    return body;
  }
  return undefined;
}

/** 502·503·504 는 백엔드가 아니라 경로(UMD·Redis·집 PC) 문제 — UMD ui-guide §4-1 */
export function infraNote(status: number): string | undefined {
  if (status === 502) return '인프라: 백엔드/UMD 연결 실패';
  if (status === 503) return '인프라: UMD local 미기동 또는 Redis 문제';
  if (status === 504) return '인프라: 응답 시간 초과';
  return undefined;
}

/** POST 응답 { data: { id } } 에서 새 id */
export function createdIdOf(result: CallResult): string | undefined {
  const body = result.responseBody as { data?: { id?: unknown } } | undefined;
  return typeof body?.data?.id === 'string' ? body.data.id : undefined;
}

