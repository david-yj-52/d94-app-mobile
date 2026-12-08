import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';

import { api, API_BASE_URL, errorCode, setAuthHooks, type ApiResponse } from '../../shared/api';
import { encryptCredential } from './credential';
import { refreshTokenFromSetCookie } from './cookie';
import type { CredentialPublicKeyResponse, LoginResponse } from './types';

// 토큰은 Keychain/Keystore(expo-secure-store)에만 둔다. 평문 AsyncStorage 금지 (DMOBILE-1 안티골)
const KEY_ACCESS = 'd94.accessToken';
const KEY_REFRESH = 'd94.refreshToken';

export type Session =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; email: string };

let session: Session = { status: 'loading' };
let accessToken: string | null = null;
const listeners = new Set<() => void>();

function setSession(next: Session) {
  session = next;
  listeners.forEach((l) => l());
}

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => session,
  );
}

/** JWT sub (d94-query 는 sub = email). 서명 검증은 서버 몫 — 표시용 */
function emailFrom(token: string): string {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).sub ?? 'user';
  } catch {
    return 'user';
  }
}

async function saveTokens(access: string, refresh: string) {
  accessToken = access;
  await SecureStore.setItemAsync(KEY_ACCESS, access);
  await SecureStore.setItemAsync(KEY_REFRESH, refresh);
}

async function clearTokens() {
  accessToken = null;
  await SecureStore.deleteItemAsync(KEY_ACCESS);
  await SecureStore.deleteItemAsync(KEY_REFRESH);
}

/** 앱 시작 시 1회. 저장된 토큰이 있으면 바로 로그인 상태 (만료됐으면 첫 401 에서 refresh) */
export async function restoreSession() {
  const [access, refresh] = await Promise.all([
    SecureStore.getItemAsync(KEY_ACCESS),
    SecureStore.getItemAsync(KEY_REFRESH),
  ]);
  if (access && refresh) {
    accessToken = access;
    setSession({ status: 'signedIn', email: emailFrom(access) });
  } else {
    setSession({ status: 'signedOut' });
  }
}

export class LoginError extends Error {}

export async function login(email: string, password: string) {
  try {
    const { data: key } = await api.get<ApiResponse<CredentialPublicKeyResponse>>('/v1/auth/public-key');
    const enc = await encryptCredential(key.data, 'login', { email, password });
    const res = await api.post<ApiResponse<LoginResponse>>('/v1/auth/login', { enc });
    const refresh = refreshTokenFromSetCookie(res.headers['set-cookie']);
    // DMOBILE-12 실기기 확인 항목: 이 플랫폼이 Set-Cookie 를 JS 에 넘겨주는가
    if (!refresh) throw new LoginError('로그인 응답에 refreshToken 이 없습니다 (Set-Cookie 미노출)');
    await saveTokens(res.data.data.accessToken, refresh);
    setSession({ status: 'signedIn', email: emailFrom(res.data.data.accessToken) });
  } catch (e) {
    if (e instanceof LoginError) throw e;
    const code = errorCode(e);
    if (code === 'AUTH_INVALID_CREDENTIALS') throw new LoginError('이메일 또는 비밀번호가 올바르지 않습니다.');
    // 서버는 암호문 ts 를 ±5분만 받는다 → 폰 시계가 틀리면 여기로 온다
    if (code === 'AUTH_CREDENTIAL_INVALID') throw new LoginError('로그인 요청이 거절되었습니다. 기기 날짜·시간이 자동 설정인지 확인하세요.');
    if (axios.isAxiosError(e) && !e.response) throw new LoginError('서버에 연결할 수 없습니다.');
    throw new LoginError(`로그인 실패 (${code ?? (axios.isAxiosError(e) ? e.response?.status : 'unknown')})`);
  }
}

async function refresh(): Promise<string | null> {
  const refreshToken = await SecureStore.getItemAsync(KEY_REFRESH);
  if (!refreshToken) return signOutLocal();
  try {
    // UMD 는 요청 Cookie 헤더를 버린다 → 본문으로 보낸다. 인터셉터를 타지 않게 기본 axios 사용
    const res = await axios.post<ApiResponse<LoginResponse>>(`${API_BASE_URL}/v1/auth/refresh`, { refreshToken });
    const next = refreshTokenFromSetCookie(res.headers['set-cookie']); // 회전된 새 refreshToken
    if (!res.data.success || !next) return signOutLocal();
    await saveTokens(res.data.data.accessToken, next);
    return res.data.data.accessToken;
  } catch {
    // ponytail: 네트워크 단절도 로그아웃 처리. 오프라인 사용이 생기면 응답 없는 실패는 구분한다
    return signOutLocal();
  }
}

async function signOutLocal(): Promise<null> {
  await clearTokens();
  setSession({ status: 'signedOut' });
  return null;
}

export async function logout() {
  const refreshToken = await SecureStore.getItemAsync(KEY_REFRESH);
  if (refreshToken) await api.post('/v1/auth/logout', { refreshToken }).catch(() => undefined);
  await signOutLocal();
}

setAuthHooks({ getAccessToken: () => accessToken, refresh });
