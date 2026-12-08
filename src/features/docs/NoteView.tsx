import { useMemo } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';

import { API_BASE_URL, currentAccessToken } from '../../shared/api';
import { DOCS_IMAGE_PREFIX, noteHtml } from './logic';

const CDN = 'https://cdn.jsdelivr.net';
const API_ORIGIN = new URL(API_BASE_URL).origin;

/**
 * 보기 모드. 본문 HTML 은 noteHtml(원시 HTML 이스케이프)로 만들고, WebView 안 스크립트가
 * [[링크]] 터치·없는 노트 흐리게·mermaid·코드 하이라이트·인증 이미지를 처리한다.
 * ponytail: 마크다운 네이티브 렌더러 대신 WebView 하나 — mermaid 때문에 어차피 필요하고 웹과 결과가 같다
 */
export function NoteView({
  content,
  missing,
  onOpenTitle,
}: {
  content: string;
  /** 아직 없는 노트 제목 (흐리게 표시) */
  missing: string[];
  onOpenTitle: (title: string) => void;
}) {
  const html = useMemo(() => page(noteHtml(content), missing, currentAccessToken() ?? ''), [content, missing]);

  return (
    <WebView
      originWhitelist={['about:blank']}
      source={{ html, baseUrl: 'about:blank' }}
      style={{ flex: 1, backgroundColor: 'transparent' }}
      // 본문 안에서 페이지 이동은 하지 않는다 — 링크는 모두 postMessage 로 받는다
      onShouldStartLoadWithRequest={(r) => r.url === 'about:blank'}
      onMessage={(e) => {
        const msg = JSON.parse(e.nativeEvent.data) as { type: 'open'; title: string } | { type: 'url'; href: string };
        if (msg.type === 'open') onOpenTitle(msg.title);
        else if (/^https?:\/\//.test(msg.href)) Linking.openURL(msg.href);
      }}
    />
  );
}

function page(body: string, missing: string[], token: string): string {
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${CDN}`,
    `style-src 'unsafe-inline' ${CDN}`,
    `connect-src ${API_ORIGIN}`,
    'img-src https: data: blob:',
    'font-src data:',
  ].join('; ');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
body{font:16px/1.65 -apple-system,system-ui,sans-serif;color:#0f172a;padding:4px 16px 48px;margin:0;word-wrap:break-word}
h1{font-size:1.5em}h2{font-size:1.3em}h3{font-size:1.1em}
a{color:#2563eb;text-decoration:none}a.missing{color:#94a3b8;border-bottom:1px dashed #94a3b8}
pre{background:#f1f5f9;padding:12px;border-radius:8px;overflow-x:auto;font-size:13px}
code{font-family:Menlo,monospace;font-size:.9em}
blockquote{border-left:4px solid #e2e8f0;margin:12px 0;padding-left:12px;color:#64748b}
table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border:1px solid #e2e8f0;padding:6px 10px}
img{max-width:100%}li:has(>input[type=checkbox]){list-style:none;margin-left:-1.2em}
.mermaid{overflow-x:auto}
</style></head><body>${body}
<script>
(function(){
  var post=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))};
  var missing=new Set(${JSON.stringify(missing)});
  document.querySelectorAll('a').forEach(function(a){
    var href=a.getAttribute('href')||'';
    if(href.indexOf('#note:')===0){var t=decodeURIComponent(href.slice(6));if(missing.has(t))a.className='missing';}
    a.addEventListener('click',function(e){e.preventDefault();
      if(href.indexOf('#note:')===0)post({type:'open',title:decodeURIComponent(href.slice(6))});else post({type:'url',href:href});});
  });
  // 노트 이미지는 인증이 필요하다 → 토큰으로 받아 blob URL 로
  document.querySelectorAll('img').forEach(function(img){
    var src=img.getAttribute('src')||'';
    if(src.indexOf(${JSON.stringify(DOCS_IMAGE_PREFIX)})!==0)return;
    img.removeAttribute('src');
    fetch(${JSON.stringify(API_BASE_URL + '/v1/docs/images/')}+src.slice(${DOCS_IMAGE_PREFIX.length}),{headers:{Authorization:'Bearer '+${JSON.stringify(token)}}})
      .then(function(r){return r.ok?r.blob():Promise.reject(r.status)})
      .then(function(b){img.src=URL.createObjectURL(b)})
      .catch(function(){img.alt='[이미지를 불러오지 못했습니다]'});
  });
  var load=function(src,cb){var s=document.createElement('script');s.src=src;s.onload=cb;document.head.appendChild(s)};
  var mm=document.querySelectorAll('code.language-mermaid');
  if(mm.length){mm.forEach(function(c){var d=document.createElement('div');d.className='mermaid';d.textContent=c.textContent;c.parentNode.replaceWith(d)});
    load('${CDN}/npm/mermaid@11/dist/mermaid.min.js',function(){mermaid.initialize({startOnLoad:false,securityLevel:'strict'});mermaid.run()});}
  var code=document.querySelectorAll('pre code[class*="language-"]');
  if(code.length){var l=document.createElement('link');l.rel='stylesheet';l.href='${CDN}/npm/highlight.js@11/styles/github.min.css';document.head.appendChild(l);
    load('${CDN}/gh/highlightjs/cdn-release@11/build/highlight.min.js',function(){code.forEach(function(c){hljs.highlightElement(c)})});}
})();
</script></body></html>`;
}
