/**
 * 응답 Set-Cookie 에서 refreshToken 값을 꺼낸다. 없으면 undefined.
 * 플랫폼마다 형태가 다르다: 배열(Android OkHttp) 또는 ", " 로 합친 문자열(iOS NSURLSession).
 */
export function refreshTokenFromSetCookie(header: string | string[] | undefined | null): string | undefined {
  const raw = Array.isArray(header) ? header.join(', ') : header ?? '';
  const value = /(?:^|[,\s])refreshToken=([^;,\s]*)/.exec(raw)?.[1];
  return value || undefined; // 로그아웃 응답의 빈 값(refreshToken=;) 은 없는 것으로 본다
}
