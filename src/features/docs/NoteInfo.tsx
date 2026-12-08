import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation, type NavigationProp } from '@react-navigation/native';

import type { RootStackParamList } from '../../navigation';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import {
  changeNoteKind,
  deriveNote,
  getBacklinks,
  getIssueTypes,
  getNotes,
  getNoteVersions,
  getProjects,
  indexDocsNoteKnowledge,
  promoteDocsTask,
  promoteNoteToCira,
  setDocsTaskStatus,
} from './api';
import { extractTasks, KIND_LABEL, KINDS, type Note, type NoteSummary, type NoteVersion } from './logic';
import { NoteView } from './NoteView';

const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

/** 정보·이력: 속성(kind 승격)·태그·Task·백링크·파생·CIRA 등록·지식화·버전 이력 */
export function NoteInfo({ note, onOpenId, onOpenTitle }: { note: Note; onOpenId: (id: string) => void; onOpenTitle: (t: string) => void }) {
  const qc = useQueryClient();
  const refresh = (n?: Note) => {
    if (n) qc.setQueryData(['docs', 'note', note.id], n);
    qc.invalidateQueries({ queryKey: ['docs'] });
  };

  const backlinks = useQuery({ queryKey: ['docs', 'backlinks', note.id], queryFn: () => getBacklinks(note.id) });
  const derived = useQuery({
    queryKey: ['docs', 'notes', { origin: note.title, vaultId: note.vaultId }],
    queryFn: () => getNotes({ origin: note.title, vaultId: note.vaultId }),
  });
  const kind = useMutation({ mutationFn: (k: Note['kind']) => changeNoteKind(note.id, k), onSuccess: refresh, onError });
  const taskStatus = useMutation({
    mutationFn: (t: { lineNo: number; done: boolean }) => setDocsTaskStatus(note.id, t.lineNo, t.done ? 'done' : 'todo'),
    onSuccess: refresh,
    onError,
  });
  const promoteTask = useMutation({ mutationFn: (lineNo: number) => promoteDocsTask(note.id, lineNo), onSuccess: refresh, onError });
  const knowledge = useMutation({
    mutationFn: () => indexDocsNoteKnowledge(note.id),
    onSuccess: (r) => Alert.alert('지식화 완료', `v${r.version} · ${r.chunks}개 청크 색인`),
    onError,
  });

  const tasks = extractTasks(note.content);

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Section title="속성">
        <View style={ui.row}>
          {KINDS.map((k) => <Chip key={k} label={KIND_LABEL[k]} on={note.kind === k} onPress={() => k !== note.kind && kind.mutate(k)} />)}
        </View>
        <Text style={ui.muted}>트랙: {note.stream ?? '—'}</Text>
        <Text style={ui.muted}>
          원본: {note.origin ? <Text style={ui.link} onPress={() => onOpenTitle(note.origin!)}>{note.origin}</Text> : '—'}
        </Text>
      </Section>

      <Section title="태그">
        {note.tags.length === 0 ? <Empty /> : <View style={ui.row}>{note.tags.map((t) => <Text key={t} style={ui.chipText}>#{t}</Text>)}</View>}
      </Section>

      <Section title={`Task (${tasks.filter((t) => t.status === 'done').length}/${tasks.length})`}>
        {tasks.length === 0 && <Empty />}
        {tasks.map((t) => (
          <View key={t.lineNo} style={ui.between}>
            <Pressable style={[ui.row, { flex: 1 }]} accessibilityRole="checkbox" accessibilityState={{ checked: t.status === 'done' }}
              onPress={() => taskStatus.mutate({ lineNo: t.lineNo, done: t.status !== 'done' })}>
              <Text style={{ fontSize: 18 }}>{t.status === 'done' ? '☑' : '☐'}</Text>
              <Text style={[ui.text, { flex: 1 }, t.status === 'done' && { color: colors.sub, textDecorationLine: 'line-through' }]}>{t.text}</Text>
            </Pressable>
            {!/^\[\[.*]]$/.test(t.text) && (
              <Pressable onPress={() => promoteTask.mutate(t.lineNo)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t.text} 노트로 만들기`}>
                <Text style={ui.link}>노트로</Text>
              </Pressable>
            )}
          </View>
        ))}
      </Section>

      <NoteList title="백링크" notes={backlinks.data ?? []} onOpen={onOpenId} />
      <NoteList title="파생 노트" notes={derived.data ?? []} onOpen={onOpenId} />
      <Derive note={note} onDone={(n) => (refresh(), onOpenId(n.id))} />
      <PromoteToCira note={note} />
      <Section title="지식화 (RAG 색인)">
        <Button title="이 노트 지식화" variant="secondary" onPress={() => knowledge.mutate()} busy={knowledge.isPending} />
      </Section>
      <Versions noteId={note.id} />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={ui.card}>
      <Text style={ui.h2}>{title}</Text>
      {children}
    </View>
  );
}

const Empty = () => <Text style={ui.muted}>—</Text>;

function NoteList({ title, notes, onOpen }: { title: string; notes: NoteSummary[]; onOpen: (id: string) => void }) {
  return (
    <Section title={`${title} (${notes.length})`}>
      {notes.length === 0 && <Empty />}
      {notes.map((n) => (
        <Pressable key={n.id} onPress={() => onOpen(n.id)} accessibilityRole="link">
          <Text style={ui.link}>{n.title}</Text>
        </Pressable>
      ))}
    </Section>
  );
}

function Derive({ note, onDone }: { note: Note; onDone: (n: Note) => void }) {
  const [title, setTitle] = useState('');
  const [stream, setStream] = useState(note.stream ?? '');
  const derive = useMutation({
    mutationFn: () => deriveNote(note.id, { title: title.trim(), stream: stream.trim() || null }),
    onSuccess: (n) => (setTitle(''), onDone(n)),
    onError,
  });
  return (
    <Section title="파생 노트 만들기">
      <TextInput style={ui.input} placeholder="새 노트 제목" value={title} onChangeText={setTitle} accessibilityLabel="파생 노트 제목" />
      <TextInput style={ui.input} placeholder="트랙 (선택)" value={stream} onChangeText={setStream} accessibilityLabel="트랙" />
      <Button title="파생" variant="secondary" onPress={() => derive.mutate()} disabled={!title.trim()} busy={derive.isPending} />
    </Section>
  );
}

function PromoteToCira({ note }: { note: Note }) {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [open, setOpen] = useState(false);
  const projects = useQuery({ queryKey: ['cira', 'projects'], queryFn: getProjects, enabled: open });
  const types = useQuery({ queryKey: ['cira', 'issue-types'], queryFn: getIssueTypes, enabled: open });
  const [projectId, setProjectId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [title, setTitle] = useState(note.title);
  const promote = useMutation({
    mutationFn: () => promoteNoteToCira(projectId, note.id, typeId || undefined, title.trim()),
    onSuccess: (issue) => (setOpen(false), nav.navigate('CiraIssue', { id: issue.id, issueKey: issue.issueKey })),
    onError,
  });

  if (!open) {
    return (
      <Section title="CIRA Task로 등록">
        <Button title="등록하기" variant="secondary" onPress={() => setOpen(true)} />
      </Section>
    );
  }
  return (
    <Section title="CIRA Task로 등록">
      <Text style={ui.muted}>프로젝트</Text>
      <View style={ui.row}>
        {projects.data?.map((p) => <Chip key={p.id} label={p.key} on={projectId === p.id} onPress={() => setProjectId(p.id)} />)}
      </View>
      <Text style={ui.muted}>유형</Text>
      <View style={ui.row}>
        {types.data?.map((t) => <Chip key={t.id} label={t.typeNm} on={typeId === t.id} onPress={() => setTypeId(t.id)} />)}
      </View>
      <TextInput style={ui.input} value={title} onChangeText={setTitle} accessibilityLabel="이슈 제목" />
      <Button title="등록" onPress={() => promote.mutate()} disabled={!projectId || !title.trim()} busy={promote.isPending} />
    </Section>
  );
}

function Versions({ noteId }: { noteId: string }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<NoteVersion | null>(null);
  const versions = useQuery({ queryKey: ['docs', 'versions', noteId], queryFn: () => getNoteVersions(noteId), enabled: open });
  return (
    <Section title="버전 이력">
      {!open ? (
        <Button title="이력 보기" variant="secondary" onPress={() => setOpen(true)} />
      ) : (
        versions.data?.map((v) => (
          <Pressable key={v.version} onPress={() => setPreview(v)} accessibilityRole="button">
            <Text style={ui.text}>v{v.version} · {v.title}</Text>
            <Text style={ui.muted}>{v.editedBy ?? '—'} · {v.editedAt.slice(0, 16).replace('T', ' ')}</Text>
          </Pressable>
        ))
      )}
      <Modal visible={!!preview} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPreview(null)}>
        <View style={[ui.between, { padding: 16 }]}>
          <Text style={ui.h2}>v{preview?.version} (읽기 전용)</Text>
          <Pressable onPress={() => setPreview(null)} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
        </View>
        {preview && <NoteView content={preview.content} missing={[]} onOpenTitle={() => undefined} />}
      </Modal>
    </Section>
  );
}
