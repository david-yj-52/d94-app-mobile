// 실행: node src/features/auth/cookie.check.ts
import assert from 'node:assert/strict';
import { refreshTokenFromSetCookie as f } from './cookie.ts';

assert.equal(f(['refreshToken=abc.def-1; Path=/; HttpOnly; Secure']), 'abc.def-1');
assert.equal(f(['foo=1; Path=/', 'refreshToken=xyz; Max-Age=604800']), 'xyz');
assert.equal(f('foo=1; Expires=Thu, 01 Jan 2026 00:00:00 GMT, refreshToken=xyz; Path=/'), 'xyz');
assert.equal(f('myrefreshToken=nope; Path=/'), undefined);
assert.equal(f('refreshToken=; Max-Age=0'), undefined);
assert.equal(f(undefined), undefined);
console.log('cookie.check ok');
