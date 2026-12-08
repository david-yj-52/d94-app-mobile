// 실행: node src/features/docs/logic.check.ts
import assert from 'node:assert/strict';
import { docsImageMarkdown, extractTasks, noteHtml, toMarkdownLinks } from './logic.ts';

const html = noteHtml('---\nkind: doc\n---\n# 제목\n\n[[A노트|별칭]] <script>alert(1)</script>\n\n```mermaid\ngraph TD; A-->B\n```\n\n- [ ] 할 일');
assert.ok(!html.includes('kind: doc'), 'frontmatter 제거');
assert.ok(html.includes('<a href="#note:A%EB%85%B8%ED%8A%B8">별칭</a>'), 'wiki 링크');
assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'), '원시 HTML 이스케이프');
assert.ok(html.includes('class="language-mermaid"'), 'mermaid 블록 유지');
assert.ok(html.includes('type="checkbox"'), 'GFM 체크박스');
assert.equal(toMarkdownLinks('[[B#h]]'), '[B](#note:B)');
assert.deepEqual(extractTasks('---\na: 1\n---\n- [x] 끝 📅 2026-12-31\ntext').map((t) => [t.lineNo, t.status, t.dueDt]), [[3, 'done', '2026-12-31']]);
assert.equal(docsImageMarkdown('abc'), '![이미지](/api/proxy/v1/docs/images/abc)');
console.log('docs logic.check ok');
