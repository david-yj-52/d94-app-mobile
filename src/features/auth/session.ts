import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';
import { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';

import { api, API_BASE_URL, errorCode, errorMessage, setAuthHooks, type ApiResponse } from '../../shared/api';
import { encryptCredential, type CredentialPurpose } from './credential';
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

// Google Cloud OAuth 클라이언트 ID (비밀값 아님). 비어 있으면 Google 버튼을 숨긴다
// WEB = d94-web AUTH_GOOGLE_ID 와 같은 값 → ID 토큰 aud. d94-query OAUTH_GOOGLE_CLIENT_IDS 에도 넣는다
export const GOOGLE_WEB_CLIENT_ID = '845992424856-chr0rqr7doj8ig45bnkpd1e65h5l0qhi.apps.googleusercontent.com';
// iOS 클라이언트. app.json google-signin 플러그인 iosUrlScheme(거꾸로 쓴 값)과 짝
const GOOGLE_IOS_CLIENT_ID = '';

/** 같은 이메일의 비밀번호 계정이 있다 → 비밀번호로 본인 확인 후 연결 (confirmGoogleLink) */
export class GoogleLinkRequired extends Error {
  constructor(readonly linkToken: string, readonly email: string, message: string) {
    super(message);
  }
}

/** 소셜 응답은 refreshToken 이 Set-Cookie 가 아니라 본문에 온다 */
async function signInWith(res: LoginResponse) {
  if (!res.refreshToken) throw new LoginError('로그인 세션을 만들지 못했습니다. 잠시 후 다시 시도하세요.');
  await saveTokens(res.accessToken, res.refreshToken);
  setSession({ status: 'signedIn', email: emailFrom(res.accessToken) });
}

/** 서버 OAuthException 메시지는 사용자용 한국어 → 그대로 보여 준다 */
function socialError(e: unknown): Error {
  if (e instanceof LoginError || e instanceof GoogleLinkRequired) return e;
  if (axios.isAxiosError(e) && !e.response) return new LoginError('서버에 연결할 수 없습니다.');
  return new LoginError(errorMessage(e));
}

/** 네이티브 Google 로그인 → ID 토큰을 d94-query 가 검증 → 가입·로그인 (웹 소셜 로그인과 같은 분기). 취소하면 false */
export async function loginWithGoogle(): Promise<boolean> {
  let idToken: string | null;
  try {
    GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (isCancelledResponse(res)) return false;
    idToken = res.data.idToken;
    // Google 세션은 쓰지 않는다 → 다음 번에도 계정 선택 창이 뜨게
    await GoogleSignin.signOut().catch(() => undefined);
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return false;
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new LoginError('Google Play 서비스를 사용할 수 없는 기기입니다.');
    // DEVELOPER_ERROR = 클라이언트 ID·SHA-1 미등록. 사용자에게는 일반 문구, 코드는 같이 남긴다
    throw new LoginError(`Google 로그인에 실패했습니다.${isErrorWithCode(e) ? ` (${e.code})` : ''}`);
  }
  if (!idToken) throw new LoginError('Google 인증 정보를 받지 못했습니다.');
  try {
    const { data } = await api.post<ApiResponse<LoginResponse>>('/v1/auth/oauth/google', { idToken });
    await signInWith(data.data);
    return true;
  } catch (e) {
    if (errorCode(e) === 'OAUTH_LINK_REQUIRED') {
      const d = (e as { response: { data: ApiResponse<{ linkToken: string; email: string }> } }).response.data;
      throw new GoogleLinkRequired(d.data.linkToken, d.data.email, errorMessage(e));
    }
    throw socialError(e);
  }
}

export async function confirmGoogleLink(linkToken: string, password: string) {
  try {
    const { data } = await api.post<ApiResponse<LoginResponse>>('/v1/auth/oauth/link-confirm', await sealed('login', { linkToken, password }));
    await signInWith(data.data);
  } catch (e) {
    throw socialError(e);
  }
}

/** 공개키를 받아 암호 봉투를 만든다. 키가 바뀔 수 있어 캐시하지 않는다 (웹과 동일) */
async function sealed(purpose: CredentialPurpose, fields: Record<string, string>) {
  const { data: key } = await api.get<ApiResponse<CredentialPublicKeyResponse>>('/v1/auth/public-key');
  return { enc: await encryptCredential(key.data, purpose, fields) };
}

/** 이메일 가입 → 성공하면 바로 로그인 (d94-web RegisterForm 과 같은 흐름) */
export async function register(name: string, email: string, password: string) {
  try {
    await api.post('/v1/auth/register', await sealed('register', { email, name, password }));
  } catch (e) {
    if (!axios.isAxiosError(e)) throw new LoginError('알 수 없는 오류가 발생했습니다.');
    if (!e.response) throw new LoginError('서버에 연결할 수 없습니다.');
    const { status } = e.response;
    // 서버는 중복 가입을 코드 없이 400 "Email already exists" 로 준다
    if (status === 400 && errorMessage(e).includes('already exists')) throw new LoginError('이미 가입된 이메일입니다.');
    if (errorCode(e) === 'AUTH_CREDENTIAL_INVALID') throw new LoginError('가입 요청이 거절되었습니다. 기기 날짜·시간이 자동 설정인지 확인하세요.');
    if (status >= 502) throw new LoginError('서버에 일시적으로 연결할 수 없습니다. 잠시 후 다시 시도하세요.');
    throw new LoginError(`회원가입 실패 (${errorCode(e) ?? status})`);
  }
  // 가입은 됐는데 로그인만 실패하면 다시 '가입'을 누르게 두지 않는다 (중복 가입 오류로 헷갈림)
  await login(email, password).catch((e: LoginError) => {
    throw new LoginError(`가입은 완료됐습니다. 로그인 화면에서 다시 로그인하세요. (${e.message})`);
  });
}

export async function login(email: string, password: string) {
  try {
    const res = await api.post<ApiResponse<LoginResponse>>('/v1/auth/login', await sealed('login', { email, password }));
    const refresh = refreshTokenFromSetCookie(res.headers['set-cookie']);
    // DMOBILE-12 실기기 확인 항목: 이 플랫폼이 Set-Cookie 를 JS 에 넘겨주는가
    if (!refresh) throw new LoginError('로그인 세션을 만들지 못했습니다. 잠시 후 다시 시도하세요.');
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
