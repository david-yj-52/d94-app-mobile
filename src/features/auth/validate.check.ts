import assert from 'node:assert/strict';
import { registerProblem } from './validate.ts';

const ok = { name: '홍길동', email: 'a@b.co', password: '12345678', confirm: '12345678' };
assert.equal(registerProblem(ok), null);
assert.match(registerProblem({ ...ok, name: ' a ' })!, /이름/);
assert.match(registerProblem({ ...ok, email: 'a@b' })!, /이메일/);
assert.match(registerProblem({ ...ok, password: '1234567', confirm: '1234567' })!, /8~72/);
assert.match(registerProblem({ ...ok, password: 'x'.repeat(73), confirm: 'x'.repeat(73) })!, /8~72/);
assert.match(registerProblem({ ...ok, confirm: '12345679' })!, /일치/);
console.log('auth validate ok');
