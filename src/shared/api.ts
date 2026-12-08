import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

// ponytail: 환경이 하나뿐이라 상수. 스테이징이 생기면 app.json extra 로 뺀다
export const API_BASE_URL = 'https://api.tongsung.site/tsh/api';

/** d94 lib-core ApiResponse */
export interface ApiResponse<T> {
  success: boolean;
  code?: string;
  message?: string;
  data: T;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
  // 배열은 status=a&status=b — Spring List<String> 바인딩 형식 (axios 기본 status[]=a)
  paramsSerializer: { indexes: null },
});

/** 실패 응답의 서버 오류 코드 (예: AUTH_CREDENTIAL_INVALID). 없으면 undefined */
export function errorCode(error: unknown): string | undefined {
  return (error as AxiosError<Partial<ApiResponse<unknown>>>)?.response?.data?.code;
}

/** 화면에 보여 줄 실패 사유: 서버 message → 상태코드 → 예외 메시지 */
export function errorMessage(error: unknown): string {
  const e = error as AxiosError<Partial<ApiResponse<unknown>>>;
  if (e?.isAxiosError) return e.response?.data?.message ?? (e.response ? `오류 ${e.response.status}` : '서버에 연결할 수 없습니다.');
  return error instanceof Error ? error.message : String(error);
}

// --- 인증 훅 (session.ts 가 등록) ---------------------------------------------
// api.ts 가 session.ts 를 import 하면 순환이 생겨서, session 쪽이 함수를 꽂아 넣는다

type AuthHooks = {
  getAccessToken: () => string | null;
  /** 새 accessToken, 실패면 null (그때 session 이 로그아웃 처리) */
  refresh: () => Promise<string | null>;
};
let hooks: AuthHooks = { getAccessToken: () => null, refresh: async () => null };
export const setAuthHooks = (h: AuthHooks) => {
  hooks = h;
};
/** axios 밖(WebView 이미지 등)에서 인증 헤더가 필요할 때 */
export const currentAccessToken = () => hooks.getAccessToken();

let inflight: Promise<string | null> | null = null;
/** 동시에 401 이 여러 개 와도 refresh 는 한 번만 (refreshToken 이 회전되므로 두 번 부르면 두 번째가 실패한다) */
export function refreshOnce(): Promise<string | null> {
  inflight ??= hooks.refresh().finally(() => {
    inflight = null;
  });
  return inflight;
}

type Retriable = InternalAxiosRequestConfig & { _retried?: boolean };

api.interceptors.request.use((config) => {
  const token = hooks.getAccessToken();
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as Retriable | undefined;
  // 로그인·refresh 자체의 401 은 토큰 만료가 아니다 → 화면이 처리
  const isAuth = (config?.url ?? '').startsWith('/v1/auth/');
  if (error.response?.status !== 401 || !config || isAuth || config._retried) throw error;
  config._retried = true;
  const token = await refreshOnce();
  if (!token) throw error;
  config.headers.Authorization = `Bearer ${token}`;
  return api(config);
});
