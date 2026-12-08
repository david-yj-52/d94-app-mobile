/** 서버 RegisterRequest 검증(@Email, name ≥2, password 8~72)과 맞춘다. 첫 번째 문제만 돌려준다 */
export function registerProblem(f: { name: string; email: string; password: string; confirm: string }): string | null {
  if (f.name.trim().length < 2) return '이름은 2자 이상 입력하세요.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return '올바른 이메일을 입력하세요.';
  if (f.password.length < 8 || f.password.length > 72) return '비밀번호는 8~72자로 입력하세요.';
  if (f.password !== f.confirm) return '비밀번호가 일치하지 않습니다.';
  return null;
}
