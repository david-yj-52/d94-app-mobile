import { useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import {
  createStudyAnnotation,
  createStudyTerm,
  deleteStudyTerm,
  getDictionary,
  getDictionaryKey,
  getStudyDocument,
  getStudyPage,
  getStudySyntax,
  getStudyTerms,
  getStudyToc,
  saveDictionaryKey,
  saveStudyPosition,
} from './api';
import { ANNOTATION_COLORS, MARK_BG, pageHtml, type AnnotationColor, type TocNode } from './logic';

type Anchor = { startBlockKey: string; startOffset: number; endBlockKey: string; endOffset: number; text: string };
type Msg =
  | { type: 'sel'; anchor: Anchor | null }
  | { type: 'pos'; blockKey: string }
  | { type: 'term'; id: string }
  | { type: 'end' }
  | { type: 'paused'; paused: boolean };

const SPEEDS = [0.1, 0.5, 1, 2, 3, 5, 7, 10];
const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));
const flatToc = (nodes: TocNode[]): TocNode[] => nodes.flatMap((n) => [n, ...flatToc(n.children)]);

/** 3-2·3-3 구조화 뷰어: [본문|단어장] + 목차 서랍 + 이어 읽기 + 자동 스크롤 + 선택 액션 */
export function StudyViewerScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'StudyViewer'>) {
  const { id } = route.params;
  const qc = useQueryClient();
  const web = useRef<ElementRef<typeof WebView>>(null);
  const doc = useQuery({ queryKey: ['study', 'document', id], queryFn: () => getStudyDocument(id) });
  const toc = useQuery({ queryKey: ['study', 'toc', id], queryFn: () => getStudyToc(id) });

  // 시작 섹션: 넘겨받은 위치 → 마지막 읽던 위치 → 목차 첫 항목
  const [sectionId, setSectionId] = useState<string | undefined>(route.params.sectionId);
  const [jumpTo, setJumpTo] = useState<string | undefined>(route.params.blockKey);
  useEffect(() => {
    if (sectionId || !doc.data || !toc.data) return;
    setSectionId(doc.data.lastSectionId ?? toc.data[0]?.pageSectionId);
    setJumpTo(doc.data.lastSectionId ? doc.data.lastBlockKey ?? undefined : undefined);
  }, [doc.data, toc.data, sectionId]);

  const page = useQuery({ queryKey: ['study', 'page', id, sectionId], queryFn: () => getStudyPage(id, sectionId!), enabled: !!sectionId });
  const [showSyntax, setShowSyntax] = useState(false);
  const syntax = useQuery({ queryKey: ['study', 'syntax', id, sectionId], queryFn: () => getStudySyntax(id, sectionId!), enabled: showSyntax && !!sectionId });

  const [tab, setTab] = useState<'body' | 'terms'>('body');
  const [drawer, setDrawer] = useState(false);
  const [speed, setSpeed] = useState<number | null>(null); // null = 자동 스크롤 끔
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [termTip, setTermTip] = useState<string | null>(null);
  const [form, setForm] = useState<{ kind: 'note' | 'term'; text: string } | null>(null);
  const [dictWord, setDictWord] = useState<string | null>(null);
  const autoNext = useRef(false);

  const refreshPage = () => qc.invalidateQueries({ queryKey: ['study', 'page', id] });
  const annotate = useMutation({
    mutationFn: (v: { color: AnnotationColor; note?: string }) => createStudyAnnotation({ documentId: id, ...anchor!, ...v }),
    onSuccess: () => (setAnchor(null), setForm(null), refreshPage(), qc.invalidateQueries({ queryKey: ['study', 'annotations'] })),
    onError,
  });
  const addTerm = useMutation({
    mutationFn: (definition: string) => createStudyTerm({ term: anchor!.text.trim(), definition, documentId: id }),
    onSuccess: () => (setAnchor(null), setForm(null), refreshPage(), qc.invalidateQueries({ queryKey: ['study', 'terms'] })),
    onError,
  });

  const html = useMemo(
    () => (page.data ? viewerPage(pageHtml(page.data, showSyntax ? syntax.data?.spans ?? [] : []), jumpTo) : ''),
    [page.data, showSyntax, syntax.data, jumpTo],
  );

  // 자동 스크롤 속도는 페이지를 다시 그리지 않고 주입
  useEffect(() => {
    web.current?.injectJavaScript(`window.setSpeed(${speed ?? 0});true;`);
  }, [speed, html]);

  const go = (sid: string, blockKey?: string) => {
    setDrawer(false);
    setAnchor(null);
    setSectionId(sid);
    setJumpTo(blockKey);
  };

  const onMessage = (raw: string) => {
    const m = JSON.parse(raw) as Msg;
    if (m.type === 'sel') setAnchor(m.anchor);
    else if (m.type === 'pos' && sectionId) saveStudyPosition(id, { sectionId, blockKey: m.blockKey }).catch(() => undefined);
    else if (m.type === 'term') setTermTip(m.id);
    else if (m.type === 'end' && page.data?.next && !autoNext.current) {
      autoNext.current = true; // 페이지 끝 → 다음 섹션 이어가기 (한 번만)
      go(page.data.next.id);
    }
  };
  useEffect(() => {
    autoNext.current = false;
  }, [sectionId]);

  if (!page.data) {
    return page.error || doc.error ? <Text style={[ui.error, { padding: 16 }]}>{errorMessage(page.error ?? doc.error)}</Text> : <ActivityIndicator style={{ marginTop: 40 }} />;
  }
  const p = page.data;
  const tip = termTip ? p.terms[termTip] : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={[ui.between, { padding: 10, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
        <View style={ui.row}>
          <Chip label="☰ 목차" on={false} onPress={() => setDrawer(true)} />
          <Chip label="본문" on={tab === 'body'} onPress={() => setTab('body')} />
          <Chip label="단어장" on={tab === 'terms'} onPress={() => setTab('terms')} />
        </View>
        <Chip label="문장구조" on={showSyntax} onPress={() => setShowSyntax((s) => !s)} />
      </View>

      {tab === 'terms' ? (
        <TermsPanel documentId={id} onChanged={refreshPage} />
      ) : (
        <>
          <Text style={[ui.muted, { paddingHorizontal: 16, paddingTop: 6 }]} numberOfLines={1}>{p.section.title}</Text>
          <WebView
            ref={web}
            key={`${sectionId}-${showSyntax}`}
            originWhitelist={['about:blank']}
            source={{ html, baseUrl: 'about:blank' }}
            onShouldStartLoadWithRequest={(r) => r.url === 'about:blank'}
            onMessage={(e) => onMessage(e.nativeEvent.data)}
            style={{ flex: 1 }}
          />
          <View style={[ui.row, { padding: 8, borderTopWidth: 1, borderTopColor: colors.line }]}>
            {p.prev && <Chip label="‹ 이전" on={false} onPress={() => go(p.prev!.id)} />}
            <Chip label={speed === null ? '자동 스크롤' : '정지'} on={speed !== null} onPress={() => setSpeed((s) => (s === null ? 1 : null))} />
            {speed !== null && (
              <ScrollView horizontal contentContainerStyle={ui.row}>
                {SPEEDS.map((s) => <Chip key={s} label={`${s}`} on={speed === s} onPress={() => setSpeed(s)} />)}
              </ScrollView>
            )}
            {p.next && speed === null && <Chip label="다음 ›" on={false} onPress={() => go(p.next!.id)} />}
          </View>
        </>
      )}

      {/* 선택 액션 바 */}
      {anchor && tab === 'body' && !form && (
        <View style={[ui.card, { position: 'absolute', left: 12, right: 12, bottom: 64, elevation: 6, shadowOpacity: 0.15, shadowRadius: 8 }]}>
          <Text style={ui.muted} numberOfLines={1}>“{anchor.text}”</Text>
          <View style={ui.row}>
            {ANNOTATION_COLORS.map((c) => (
              <Pressable key={c} onPress={() => annotate.mutate({ color: c })} accessibilityRole="button" accessibilityLabel={`${c} 마킹`}
                style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: MARK_BG[c], borderWidth: 1, borderColor: colors.line }} />
            ))}
            <Chip label="노트" on={false} onPress={() => setForm({ kind: 'note', text: '' })} />
            <Chip label="단어장" on={false} onPress={() => setForm({ kind: 'term', text: '' })} />
            {/^\s*[A-Za-z'-]+\s*$/.test(anchor.text) && <Chip label="영영사전" on={false} onPress={() => setDictWord(anchor.text.trim().toLowerCase())} />}
          </View>
        </View>
      )}

      {/* 노트·단어장 입력 */}
      <Modal visible={!!form} transparent animationType="fade" onRequestClose={() => setForm(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={ui.card}>
            <Text style={ui.h2}>{form?.kind === 'note' ? '노트' : `단어장: ${anchor?.text.trim()}`}</Text>
            <TextInput style={[ui.input, { minHeight: 80 }]} multiline autoFocus value={form?.text ?? ''}
              placeholder={form?.kind === 'note' ? '메모' : '뜻'} onChangeText={(t) => setForm((f) => (f ? { ...f, text: t } : f))} />
            <View style={ui.row}>
              <Button title="저장" disabled={!form?.text.trim()} busy={annotate.isPending || addTerm.isPending}
                onPress={() => (form?.kind === 'note' ? annotate.mutate({ color: 'yellow', note: form.text.trim() }) : addTerm.mutate(form!.text.trim()))} />
              <Button title="취소" variant="secondary" onPress={() => setForm(null)} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!tip} transparent animationType="fade" onRequestClose={() => setTermTip(null)}>
        <Pressable style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => setTermTip(null)}>
          <View style={ui.card}>
            <Text style={ui.h2}>{tip?.term}</Text>
            <Text style={ui.text}>{tip?.definition}</Text>
            <Text style={ui.muted}>{tip?.scope === 'GLOBAL' ? '전체 문서' : '이 문서'}</Text>
          </View>
        </Pressable>
      </Modal>

      {dictWord && <DictionarySheet word={dictWord} onClose={() => setDictWord(null)} />}

      <Modal visible={drawer} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDrawer(false)}>
        <View style={[ui.between, { padding: 16 }]}>
          <Text style={ui.h2}>목차</Text>
          <Pressable onPress={() => setDrawer(false)} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 4 }}>
          {p.outline.length > 0 && <Text style={ui.muted}>이 페이지</Text>}
          {p.outline.map((o) => (
            <Pressable key={o.blockKey} onPress={() => go(p.section.id, o.blockKey)} style={{ paddingLeft: (o.level - 1) * 12, paddingVertical: 4 }}>
              <Text style={ui.link}>{o.title}</Text>
            </Pressable>
          ))}
          <Text style={[ui.muted, { marginTop: 12 }]}>전체 목차</Text>
          {flatToc(toc.data ?? []).map((n) => (
            <Pressable key={n.id} onPress={() => go(n.pageSectionId, n.anchorBlockKey)} style={{ paddingLeft: (n.level - 1) * 12, paddingVertical: 4 }}>
              <Text style={[ui.text, n.pageSectionId === sectionId && { color: colors.brand, fontWeight: '700' }]}>{n.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </Modal>
    </View>
  );
}

function TermsPanel({ documentId, onChanged }: { documentId: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const terms = useQuery({ queryKey: ['study', 'terms', documentId], queryFn: () => getStudyTerms(documentId) });
  const remove = useMutation({ mutationFn: deleteStudyTerm, onSuccess: () => (qc.invalidateQueries({ queryKey: ['study', 'terms'] }), onChanged()), onError });
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      {terms.data?.length === 0 && <Text style={ui.muted}>본문에서 단어를 선택해 단어장에 등록하세요.</Text>}
      {terms.data?.map((t) => (
        <View key={t.id} style={ui.card}>
          <View style={ui.between}>
            <Text style={ui.h2}>{t.term}</Text>
            <Text style={ui.muted}>{t.scope === 'GLOBAL' ? '전체' : '이 문서'}</Text>
          </View>
          <Text style={ui.text}>{t.definition}</Text>
          <Pressable onPress={() => remove.mutate(t.id)} hitSlop={8} accessibilityRole="button"><Text style={ui.error}>삭제</Text></Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

/** Merriam-Webster 영영 사전. 개인 API 키가 없으면 등록부터 */
function DictionarySheet({ word, onClose }: { word: string; onClose: () => void }) {
  const qc = useQueryClient();
  const key = useQuery({ queryKey: ['study', 'dictKey'], queryFn: getDictionaryKey });
  const dict = useQuery({ queryKey: ['study', 'dict', word], queryFn: () => getDictionary(word), enabled: !!key.data?.registered, staleTime: Infinity, retry: false });
  const [apiKey, setApiKey] = useState('');
  const save = useMutation({ mutationFn: () => saveDictionaryKey(apiKey.trim()), onSuccess: (d) => qc.setQueryData(['study', 'dictKey'], d), onError });

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[ui.between, { padding: 16 }]}>
        <Text style={ui.h2}>{word}</Text>
        <Pressable onPress={onClose} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={ui.screen}>
        {key.isLoading || dict.isLoading ? <ActivityIndicator /> : null}
        {key.data && !key.data.registered && (
          <View style={ui.card}>
            <Text style={ui.text}>영영 사전을 쓰려면 Merriam-Webster API 키를 등록하세요.</Text>
            {key.data.reference && <Text style={ui.muted}>{key.data.reference}</Text>}
            <TextInput style={ui.input} placeholder="API 키" autoCapitalize="none" secureTextEntry value={apiKey} onChangeText={setApiKey} />
            <Button title="등록" disabled={!apiKey.trim()} busy={save.isPending} onPress={() => save.mutate()} />
          </View>
        )}
        {dict.error && <Text style={ui.error}>{errorMessage(dict.error)}</Text>}
        {dict.data?.status === 'NOT_FOUND' && (
          <Text style={ui.muted}>찾지 못했습니다.{dict.data.suggestions.length ? ` 혹시: ${dict.data.suggestions.join(', ')}` : ''}</Text>
        )}
        {dict.data?.entries.map((en, i) => (
          <View key={i} style={ui.card}>
            <Text style={ui.h2}>{en.headword} <Text style={ui.muted}>{en.pos}</Text></Text>
            {en.senses.map((s, j) => (
              <View key={j}>
                <Text style={ui.text}>{j + 1}. {s.definition}</Text>
                {s.example && <Text style={ui.muted}>“{s.example}”</Text>}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </Modal>
  );
}

/** 뷰어 WebView 문서. 본문은 pageHtml(이스케이프 완료). 스크립트: 위치 이동·이어 읽기·선택·단어 탭·자동 스크롤 */
function viewerPage(body: string, jumpTo?: string): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>
body{font:17px/1.75 Georgia,serif;color:#0f172a;padding:8px 18px 50vh;margin:0}
h1,h2,h3,h4{font-family:-apple-system,system-ui,sans-serif;line-height:1.3}
p.li{padding-left:1em;text-indent:-.8em}p.li::before{content:'• '}
p.figure{color:#64748b;font-style:italic;text-align:center}
.table{overflow-x:auto}table{border-collapse:collapse;font-size:14px}td,th{border:1px solid #e2e8f0;padding:4px 8px}
.term{border-bottom:1px dotted #6366f1}
</style></head><body>${body}
<script>
(function(){
  var post=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))};
  var blockOf=function(n){var el=n.nodeType===1?n:n.parentElement;while(el&&el!==document.body){if(el.dataset&&el.dataset.blockKey&&el.dataset.blockType!=='TABLE')return el;el=el.parentElement}return null};
  var offsetIn=function(b,c,o){var r=document.createRange();r.setStart(b,0);r.setEnd(c,o);return r.toString().length};
  var jump=${JSON.stringify(jumpTo ?? null)};
  if(jump){var t=document.querySelector('[data-block-key="'+jump.replace(/"/g,'')+'"]');if(t)t.scrollIntoView();}
  // 이어 읽기: 스크롤이 0.5초 멈추면 화면 맨 위 블록을 보고
  var st;window.addEventListener('scroll',function(){clearTimeout(st);st=setTimeout(function(){
    var bs=document.querySelectorAll('[data-block-key]');for(var i=0;i<bs.length;i++){if(bs[i].getBoundingClientRect().bottom>0){post({type:'pos',blockKey:bs[i].dataset.blockKey});break}}
  },500)});
  // 선택 → 블록 키·오프셋 (d94-web lib/study/selection.ts 와 같은 규칙)
  var sl;document.addEventListener('selectionchange',function(){clearTimeout(sl);sl=setTimeout(function(){
    var s=window.getSelection();if(!s||s.isCollapsed||!s.rangeCount)return post({type:'sel',anchor:null});
    var r=s.getRangeAt(0),a=blockOf(r.startContainer),b=blockOf(r.endContainer),text=r.toString();
    if(!a||!b||!text.trim())return post({type:'sel',anchor:null});
    post({type:'sel',anchor:{startBlockKey:a.dataset.blockKey,startOffset:offsetIn(a,r.startContainer,r.startOffset),endBlockKey:b.dataset.blockKey,endOffset:offsetIn(b,r.endContainer,r.endOffset),text:text}});
  },400)});
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('.term');if(t&&window.getSelection().isCollapsed)post({type:'term',id:t.dataset.term})});
  // 자동 스크롤: 터치하면 일시정지, 떼고 1초 뒤 재개. 끝에 닿으면 다음 섹션
  var speed=0,held=false,acc=0,ended=false;
  window.setSpeed=function(v){speed=v};
  document.addEventListener('touchstart',function(){held=true});
  document.addEventListener('touchend',function(){setTimeout(function(){held=false},1000)});
  (function tick(){if(speed>0&&!held){acc+=speed*0.6;if(acc>=1){window.scrollBy(0,Math.floor(acc));acc-=Math.floor(acc)}
    if(!ended&&window.innerHeight+window.scrollY>=document.body.scrollHeight-4){ended=true;post({type:'end'})}}
    requestAnimationFrame(tick)})();
})();
</script></body></html>`;
}
