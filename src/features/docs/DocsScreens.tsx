import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { NavigationProp } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import {
  createDocsFolder,
  createNote,
  deleteDocsFolder,
  deleteNote,
  getDocsFolders,
  getDocsTasks,
  getDocsVaults,
  getNote,
  getNotes,
  moveDocsFolder,
  renameDocsFolder,
  searchDocsKnowledge,
  setDocsTaskStatus,
} from './api';
import { KIND_LABEL, type DocsFolder, type NoteSummary, type TaskStatus } from './logic';
import { NoteEditor } from './NoteEditor';
import { NoteInfo } from './NoteInfo';
import { NoteView } from './NoteView';

type Nav = NavigationProp<RootStackParamList>;
const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

/**
 * [[제목]] 열기: 목록에서 찾아 이동, 없으면 그 제목으로 만들고 편집 모드로 (Obsidian 동작).
 * vaultId 를 주면 그 vault 안에서만 찾고 그 vault 에 만든다.
 * ponytail: 목록은 서버가 500건까지 준다. 넘으면 by-title API 로
 */
async function openTitle(qc: QueryClient, nav: Nav, title: string, vaultId?: string, folderId: string | null = null) {
  try {
    const all = await qc.fetchQuery({ queryKey: ['docs', 'notes', {}], queryFn: () => getNotes() });
    const hit = all.find((n) => n.title === title && (!vaultId || n.vaultId === vaultId));
    if (hit) return nav.navigate('NoteDetail', { id: hit.id });
    const n = await createNote({ title, content: '', folderId, vaultId });
    qc.invalidateQueries({ queryKey: ['docs', 'notes'] });
    nav.navigate('NoteDetail', { id: n.id, edit: true });
  } catch (e) {
    onError(e);
  }
}

function NoteRow({ n, onPress }: { n: NoteSummary; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[ui.between, { paddingVertical: 8 }]} accessibilityRole="link">
      <Text style={[ui.chipText, { color: colors.sub }]}>{KIND_LABEL[n.kind]}</Text>
      <Text style={[ui.text, { flex: 1 }]} numberOfLines={1}>{n.title}</Text>
      {n.modifiedAt && <Text style={ui.muted}>{new Date(n.modifiedAt).toLocaleDateString('ko-KR')}</Text>}
    </Pressable>
  );
}

// ── 2-1 Docs 홈 ────────────────────────────────────────────────────────────────

export function DocsHomeScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Docs'>) {
  const qc = useQueryClient();
  const vaults = useQuery({ queryKey: ['docs', 'vaults'], queryFn: getDocsVaults });
  const [scope, setScope] = useState('ALL');
  const [idea, setIdea] = useState('');
  const [q, setQ] = useState('');
  const [rag, setRag] = useState('');
  const vaultId = scope === 'ALL' ? undefined : scope;

  const recent = useQuery({ queryKey: ['docs', 'notes', { vaultId: scope }], queryFn: () => getNotes({ vaultId: scope }) });
  const found = useQuery({
    queryKey: ['docs', 'notes', { vaultId: scope, q }],
    queryFn: () => getNotes({ vaultId: scope, q }),
    enabled: q.trim().length > 0,
  });
  const knowledge = useMutation({ mutationFn: () => searchDocsKnowledge(rag.trim(), vaultId), onError });

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>
        <Button title="☰ 폴더" variant="secondary" onPress={() => navigation.navigate('DocsFolders', { scope })} />
        <Button title="Task 모아보기" variant="secondary" onPress={() => navigation.navigate('DocsTasks')} />
      </View>
      <View style={ui.row}>
        <Chip label="전체" on={scope === 'ALL'} onPress={() => setScope('ALL')} />
        {vaults.data?.map((v) => <Chip key={v.id} label={v.name} on={scope === v.id} onPress={() => setScope(v.id)} />)}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>아이디어 기록</Text>
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="떠오른 아이디어를 한 줄로" value={idea} onChangeText={setIdea}
            returnKeyType="done" accessibilityLabel="새 아이디어 제목"
            onSubmitEditing={() => idea.trim() && openTitle(qc, navigation, idea.trim(), vaultId).then(() => setIdea(''))} />
          <Button title="기록" disabled={!idea.trim()} onPress={() => openTitle(qc, navigation, idea.trim(), vaultId).then(() => setIdea(''))} />
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>빠른 전환</Text>
        <TextInput style={ui.input} placeholder="노트 제목 검색" value={q} onChangeText={setQ} accessibilityLabel="노트 검색" />
        {found.data?.slice(0, 20).map((n) => <NoteRow key={n.id} n={n} onPress={() => navigation.navigate('NoteDetail', { id: n.id })} />)}
        {found.data?.length === 0 && <Text style={ui.muted}>일치하는 노트가 없습니다.</Text>}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>RAG 지식 검색</Text>
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="찾고 싶은 지식" value={rag} onChangeText={setRag}
            onSubmitEditing={() => rag.trim() && knowledge.mutate()} accessibilityLabel="RAG 지식 검색어" />
          <Button title="검색" disabled={!rag.trim()} busy={knowledge.isPending} onPress={() => knowledge.mutate()} />
        </View>
        {knowledge.data?.map((hit) => (
          <Pressable key={`${hit.noteId}-${hit.chunkIndex}`} onPress={() => navigation.navigate('NoteDetail', { id: hit.noteId })}
            style={{ paddingVertical: 6, gap: 2 }} accessibilityRole="link">
            <Text style={ui.link}>{hit.title}</Text>
            <Text style={ui.text} numberOfLines={3}>{hit.content}</Text>
            <Text style={ui.muted}>점수 {hit.score.toFixed(2)} · 청크 {hit.chunkIndex + 1}</Text>
          </Pressable>
        ))}
        {knowledge.data?.length === 0 && <Text style={ui.muted}>지식화된 관련 문서를 찾지 못했습니다.</Text>}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>최근 노트</Text>
        {recent.isLoading && <ActivityIndicator />}
        {recent.error && <Text style={ui.error}>{errorMessage(recent.error)}</Text>}
        {recent.data?.slice(0, 15).map((n) => <NoteRow key={n.id} n={n} onPress={() => navigation.navigate('NoteDetail', { id: n.id })} />)}
        {recent.data?.length === 0 && <Text style={ui.muted}>아직 노트가 없습니다.</Text>}
      </View>
    </ScrollView>
  );
}

// ── 2-1 폴더/Vault 서랍 ────────────────────────────────────────────────────────

/** 폴더 트리를 들여쓰기 순서로 편다 */
function flatten(folders: DocsFolder[], parentId: string | null = null, depth = 0): { f: DocsFolder; depth: number }[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .flatMap((f) => [{ f, depth }, ...flatten(folders, f.id, depth + 1)]);
}

export function DocsFoldersScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'DocsFolders'>) {
  const qc = useQueryClient();
  const vaults = useQuery({ queryKey: ['docs', 'vaults'], queryFn: getDocsVaults });
  const folders = useQuery({ queryKey: ['docs', 'folders', route.params.scope], queryFn: () => getDocsFolders(route.params.scope) });
  const [sel, setSel] = useState<{ vaultId: string; folder: DocsFolder | null } | null>(null);
  const [name, setName] = useState('');
  const [moving, setMoving] = useState(false);
  const notes = useQuery({
    queryKey: ['docs', 'notes', { vaultId: sel?.vaultId, folderId: sel?.folder?.id ?? '' }],
    queryFn: () => getNotes({ vaultId: sel!.vaultId, folderId: sel!.folder?.id ?? '' }),
    enabled: !!sel,
  });

  const done = () => (setName(''), setMoving(false), qc.invalidateQueries({ queryKey: ['docs'] }));
  const mkdir = useMutation({ mutationFn: () => createDocsFolder(name.trim(), sel!.folder?.id ?? null, sel!.vaultId), onSuccess: done, onError });
  const rename = useMutation({ mutationFn: () => renameDocsFolder(sel!.folder!.id, name.trim()), onSuccess: done, onError });
  const move = useMutation({ mutationFn: (parentId: string | null) => moveDocsFolder(sel!.folder!.id, parentId), onSuccess: done, onError });
  const rmdir = useMutation({ mutationFn: () => deleteDocsFolder(sel!.folder!.id), onSuccess: () => (setSel(null), done()), onError });

  const shown = (vaults.data ?? []).filter((v) => route.params.scope === 'ALL' || v.id === route.params.scope);
  const vaultFolders = (vid: string) => (folders.data ?? []).filter((f) => f.vaultId === vid);

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      {shown.map((v) => (
        <View key={v.id} style={ui.card}>
          <Pressable onPress={() => setSel({ vaultId: v.id, folder: null })} accessibilityRole="button">
            <Text style={[ui.h2, sel?.vaultId === v.id && !sel.folder && { color: colors.brand }]}>
              {v.type === 'TEAM' ? '👥' : '🔒'} {v.name}
            </Text>
          </Pressable>
          {flatten(vaultFolders(v.id)).map(({ f, depth }) => (
            <Pressable key={f.id} onPress={() => setSel({ vaultId: v.id, folder: f })} accessibilityRole="button"
              style={{ paddingLeft: 12 + depth * 16, paddingVertical: 6, borderRadius: 6, backgroundColor: sel?.folder?.id === f.id ? '#eff6ff' : 'transparent' }}>
              <Text style={ui.text}>📁 {f.name}</Text>
            </Pressable>
          ))}
        </View>
      ))}

      {sel && (
        <View style={ui.card}>
          <Text style={ui.h2}>{sel.folder?.name ?? '최상위'}</Text>
          <TextInput style={ui.input} placeholder="이름 (새 폴더·새 노트·이름 변경)" value={name} onChangeText={setName} accessibilityLabel="이름" />
          <View style={ui.row}>
            <Button title="새 노트" disabled={!name.trim()}
              onPress={() => openTitle(qc, navigation, name.trim(), sel.vaultId, sel.folder?.id ?? null).then(() => setName(''))} />
            <Button title="새 폴더" variant="secondary" disabled={!name.trim()} busy={mkdir.isPending} onPress={() => mkdir.mutate()} />
            {sel.folder && (
              <>
                <Button title="이름 변경" variant="secondary" disabled={!name.trim()} busy={rename.isPending} onPress={() => rename.mutate()} />
                <Button title="이동" variant="secondary" onPress={() => setMoving((m) => !m)} />
                <Button title="삭제" variant="danger" busy={rmdir.isPending}
                  onPress={() => Alert.alert('폴더 삭제', `‘${sel.folder!.name}’ 폴더를 삭제할까요?`, [
                    { text: '취소', style: 'cancel' },
                    { text: '삭제', style: 'destructive', onPress: () => rmdir.mutate() },
                  ])} />
              </>
            )}
          </View>
          {moving && sel.folder && (
            <View style={ui.row}>
              <Text style={ui.muted}>옮길 위치:</Text>
              <Chip label="최상위" on={false} onPress={() => move.mutate(null)} />
              {vaultFolders(sel.vaultId)
                .filter((f) => f.id !== sel.folder!.id)
                .map((f) => <Chip key={f.id} label={f.name} on={false} onPress={() => move.mutate(f.id)} />)}
            </View>
          )}
          {notes.data?.map((n) => <NoteRow key={n.id} n={n} onPress={() => navigation.navigate('NoteDetail', { id: n.id })} />)}
          {notes.data?.length === 0 && <Text style={ui.muted}>노트가 없습니다.</Text>}
        </View>
      )}
    </ScrollView>
  );
}

// ── 2-2·2-3·2-4 노트 상세: 보기 · 편집 · 정보·이력 ─────────────────────────────

export function NoteDetailScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'NoteDetail'>) {
  const qc = useQueryClient();
  const { id } = route.params;
  const [mode, setMode] = useState<'view' | 'edit' | 'info'>(route.params.edit ? 'edit' : 'view');
  const note = useQuery({ queryKey: ['docs', 'note', id], queryFn: () => getNote(id) });
  const remove = useMutation({
    mutationFn: () => deleteNote(id),
    onSuccess: () => (qc.invalidateQueries({ queryKey: ['docs'] }), navigation.goBack()),
    onError,
  });

  if (note.isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!note.data) return <Text style={[ui.error, { padding: 16 }]}>{errorMessage(note.error)}</Text>;
  const n = note.data;
  const open = (title: string) => openTitle(qc, navigation, title, n.vaultId, n.folderId);

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={[ui.between, { padding: 12, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
        <View style={ui.row}>
          <Chip label="보기" on={mode === 'view'} onPress={() => setMode('view')} />
          <Chip label="편집" on={mode === 'edit'} onPress={() => setMode('edit')} />
          <Chip label="정보·이력" on={mode === 'info'} onPress={() => setMode('info')} />
        </View>
        <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="노트 삭제"
          onPress={() => Alert.alert('노트 삭제', `‘${n.title}’을 삭제할까요?`, [
            { text: '취소', style: 'cancel' },
            { text: '삭제', style: 'destructive', onPress: () => remove.mutate() },
          ])}>
          <Text style={ui.error}>삭제</Text>
        </Pressable>
      </View>
      {mode === 'view' && (
        <>
          <Text style={[ui.h1, { paddingHorizontal: 16, paddingTop: 12 }]}>{n.title}</Text>
          <NoteView content={n.content} missing={n.links.filter((l) => !l.exists).map((l) => l.title)} onOpenTitle={open} />
        </>
      )}
      {/* key: 서버 버전이 바뀌면(다른 기기 수정 후 재진입) 편집기를 새로 */}
      {mode === 'edit' && <NoteEditor key={n.id} note={n} />}
      {mode === 'info' && <NoteInfo note={n} onOpenId={(nid) => navigation.push('NoteDetail', { id: nid })} onOpenTitle={open} />}
    </View>
  );
}

// ── 2-4 Task 모아보기 ──────────────────────────────────────────────────────────

const STATUS: { s: TaskStatus; label: string }[] = [
  { s: 'todo', label: '할 일' },
  { s: 'doing', label: '진행 중' },
  { s: 'done', label: '완료' },
];

export function DocsTasksScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'DocsTasks'>) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [tag, setTag] = useState('');
  const [stream, setStream] = useState('');
  const [dueBefore, setDueBefore] = useState('');
  const filters = { status, tag: tag.trim() || undefined, stream: stream.trim() || undefined, dueBefore: /^\d{4}-\d{2}-\d{2}$/.test(dueBefore) ? dueBefore : undefined };
  const tasks = useQuery({ queryKey: ['docs', 'tasks', filters], queryFn: () => getDocsTasks(filters) });
  const change = useMutation({
    mutationFn: (t: { noteId: string; lineNo: number; s: TaskStatus }) => setDocsTaskStatus(t.noteId, t.lineNo, t.s),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['docs'] }),
    onError,
  });

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>{STATUS.map((x) => <Chip key={x.s} label={x.label} on={status === x.s} onPress={() => setStatus(x.s)} />)}</View>
      <View style={ui.row}>
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="#태그" autoCapitalize="none" value={tag} onChangeText={setTag} accessibilityLabel="태그 필터" />
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="트랙" autoCapitalize="none" value={stream} onChangeText={setStream} accessibilityLabel="트랙 필터" />
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="마감 ≤ YYYY-MM-DD" value={dueBefore} onChangeText={setDueBefore}
          keyboardType="numbers-and-punctuation" accessibilityLabel="마감일 필터" />
      </View>
      {tasks.isLoading && <ActivityIndicator />}
      {tasks.error && <Text style={ui.error}>{errorMessage(tasks.error)}</Text>}
      {tasks.data?.length === 0 && <Text style={ui.muted}>Task 가 없습니다.</Text>}
      {tasks.data?.map((t) => (
        <View key={`${t.noteId}-${t.lineNo}`} style={ui.card}>
          <Text style={ui.text}>{t.text}</Text>
          <View style={ui.between}>
            <Pressable onPress={() => navigation.navigate('NoteDetail', { id: t.noteId })} accessibilityRole="link" style={{ flex: 1 }}>
              <Text style={ui.link} numberOfLines={1}>{t.noteTitle}</Text>
            </Pressable>
            {t.dueDt && <Text style={ui.muted}>📅 {t.dueDt}</Text>}
          </View>
          <View style={ui.row}>
            {STATUS.filter((x) => x.s !== t.status).map((x) => (
              <Chip key={x.s} label={`→ ${x.label}`} on={false} onPress={() => change.mutate({ noteId: t.noteId, lineNo: t.lineNo, s: x.s })} />
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
