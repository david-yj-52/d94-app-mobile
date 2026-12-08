// 실행: node src/shared/api.check.ts — 동시 401 에서 refresh 가 한 번만 불리는지
import assert from 'node:assert/strict';
import { refreshOnce, setAuthHooks } from './api.ts';

let calls = 0;
setAuthHooks({
  getAccessToken: () => null,
  refresh: () => new Promise((r) => setTimeout(() => r(`token-${++calls}`), 10)),
});

const results = await Promise.all([refreshOnce(), refreshOnce(), refreshOnce()]);
assert.deepEqual(results, ['token-1', 'token-1', 'token-1']);
assert.equal(calls, 1);
assert.equal(await refreshOnce(), 'token-2'); // 끝난 뒤에는 새로 부른다
console.log('api.check ok');
