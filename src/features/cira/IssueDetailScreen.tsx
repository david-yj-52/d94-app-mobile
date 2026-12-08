import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { api, errorMessage, type ApiResponse } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { NoteView } from '../docs/NoteView';
import { createComment, deleteComment, getComments, updateComment } from './api/comments';
import { ensureIssueMainDoc, getIssueDocs } from './api/issueDocs';
import { deleteIssue, getAvailableTransitions, getIssue, updateIssue, updateIssueStatus } from './api/issues';
import { getSprints } from './api/sprints';
import type { CommentResponse } from './types/comment';
import type { Priority, UpdateIssueRequest } from './types/issue';

const PRIORITIES: Priority[] = ['HIGHEST', 'HIGH', 'MEDIUM', 'LOW', 'LOWEST'];
const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

/** 4-2 이슈 상세: 본문(Markdown)·상태 전이·우선순위·포인트·마감·스프린트·커스텀 필드·Docs 연계·댓글 */
export function IssueDetailScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CiraIssue'>) {
  const { id } = route.params;
  const qc = useQueryClient();
  const issue = useQuery({ queryKey: ['cira', 'issue', id], queryFn: () => getIssue(id) });
  const projectId = issue.data?.projectId;
  const transitions = useQuery({ queryKey: ['cira', 'transitions', id], queryFn: () => getAvailableTransitions(id) });
  const sprints = useQuery({ queryKey: ['cira', 'sprints', projectId], queryFn: () => getSprints(projectId!), enabled: !!projectId });
  const members = useQuery({
    queryKey: ['cira', 'members', projectId],
    queryFn: async () => (await api.get<ApiResponse<{ userId: string; userNm: string; email: string }[]>>(`/v1/projects/${projectId}/members`)).data.data,
    enabled: !!projectId,
  });
  const docs = useQuery({ queryKey: ['cira', 'issue-docs', id], queryFn: () => getIssueDocs(projectId!, id), enabled: !!projectId });

  const [statusSheet, setStatusSheet] = useState(false);
  const [edit, setEdit] = useState<{ title: string; content: string; storyPnt: string; dueDt: string } | null>(null);

  const done = () => qc.invalidateQueries({ queryKey: ['cira'] });
  const update = useMutation({ mutationFn: (req: UpdateIssueRequest) => updateIssue(id, req), onSuccess: () => (setEdit(null), done()), onError });
  const status = useMutation({ mutationFn: (statusId: string) => updateIssueStatus(id, statusId), onSuccess: () => (setStatusSheet(false), done()), onError });
  const remove = useMutation({ mutationFn: () => deleteIssue(id), onSuccess: () => (done(), navigation.goBack()), onError });
  const ensureDoc = useMutation({
    mutationFn: () => ensureIssueMainDoc(projectId!, id),
    onSuccess: (d) => (done(), d.main && navigation.navigate('NoteDetail', { id: d.main.noteId })),
    onError,
  });

  if (issue.isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!issue.data) return <Text style={[ui.error, { padding: 16 }]}>{errorMessage(issue.error)}</Text>;
  const i = issue.data;

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={[ui.muted, ui.mono]}>{i.issueKey} · {i.issueTypeNm ?? ''}</Text>
        {edit ? (
          <>
            <TextInput style={[ui.input, ui.h2]} value={edit.title} onChangeText={(t) => setEdit({ ...edit, title: t })} accessibilityLabel="제목" />
            <TextInput style={[ui.input, { minHeight: 160, textAlignVertical: 'top' }]} multiline value={edit.content}
              onChangeText={(t) => setEdit({ ...edit, content: t })} accessibilityLabel="본문" />
            <View style={ui.row}>
              <TextInput style={[ui.input, { flex: 1 }]} placeholder="스토리 포인트" keyboardType="decimal-pad" value={edit.storyPnt}
                onChangeText={(t) => setEdit({ ...edit, storyPnt: t })} accessibilityLabel="스토리 포인트" />
              <TextInput style={[ui.input, { flex: 1 }]} placeholder="마감 YYYY-MM-DD" value={edit.dueDt}
                onChangeText={(t) => setEdit({ ...edit, dueDt: t })} accessibilityLabel="마감일" />
            </View>
            <View style={ui.row}>
              <Button title="저장" busy={update.isPending} disabled={!edit.title.trim()}
                onPress={() => update.mutate({
                  title: edit.title.trim(), content: edit.content,
                  storyPnt: edit.storyPnt.trim() ? Number(edit.storyPnt) : undefined, dueDt: edit.dueDt.trim() || undefined,
                })} />
              <Button title="취소" variant="secondary" onPress={() => setEdit(null)} />
            </View>
          </>
        ) : (
          <>
            <Text style={ui.h1}>{i.title}</Text>
            <View style={ui.row}>
              <Chip label={`상태: ${i.statusNm ?? '-'} ▾`} on onPress={() => setStatusSheet(true)} />
              <Text style={ui.muted}>담당 {i.assignee?.name ?? '-'} · 보고 {i.reporter?.name ?? '-'}</Text>
            </View>
            <Text style={ui.muted}>포인트 {i.storyPnt ?? '-'} · 마감 {i.dueDt ?? '-'} · 수정 {i.modifiedAt.slice(0, 10)}</Text>
            <Pressable onPress={() => setEdit({ title: i.title, content: i.content ?? '', storyPnt: i.storyPnt?.toString() ?? '', dueDt: i.dueDt ?? '' })}
              accessibilityRole="button"><Text style={ui.link}>편집</Text></Pressable>
          </>
        )}
      </View>

      {!edit && !!i.content && (
        <View style={[ui.card, { height: 320, padding: 0, overflow: 'hidden' }]}>
          <NoteView content={i.content} missing={[]} onOpenTitle={() => undefined} />
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.h2}>우선순위</Text>
        <View style={ui.row}>
          {PRIORITIES.map((p) => <Chip key={p} label={p} on={i.priority === p} onPress={() => p !== i.priority && update.mutate({ priority: p })} />)}
        </View>
        <Text style={ui.h2}>담당자</Text>
        <View style={ui.row}>
          {members.data?.map((m) => (
            <Chip key={m.userId} label={m.userNm} on={i.assignee?.email === m.email}
              onPress={() => i.assignee?.email !== m.email && update.mutate({ assigneeId: m.userId })} />
          ))}
        </View>
        <Text style={ui.h2}>스프린트</Text>
        <View style={ui.row}>
          {sprints.data?.filter((s) => s.sprintStat !== 'Completed').map((s) => (
            <Chip key={s.id} label={s.sprintNm} on={i.sprintId === s.id} onPress={() => s.id !== i.sprintId && update.mutate({ sprintId: s.id })} />
          ))}
          {sprints.data?.length === 0 && <Text style={ui.muted}>스프린트 없음</Text>}
        </View>
        {i.customFields && Object.keys(i.customFields).length > 0 && (
          <>
            <Text style={ui.h2}>커스텀 필드</Text>
            {/* ponytail: 읽기 전용. 필드 정의(유형·옵션)를 받아 편집기를 그리는 건 수요가 생기면 */}
            {Object.entries(i.customFields).map(([k, v]) => (
              <Text key={k} style={ui.muted}>{k}: {Array.isArray(v) ? v.join(', ') : String(v ?? '-')}</Text>
            ))}
          </>
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>Docs</Text>
        {docs.data?.main ? (
          <Pressable onPress={() => navigation.navigate('NoteDetail', { id: docs.data!.main!.noteId })} accessibilityRole="link">
            <Text style={ui.link}>📄 {docs.data.main.title}</Text>
          </Pressable>
        ) : (
          <Button title="메인 노트 만들기" variant="secondary" onPress={() => ensureDoc.mutate()} busy={ensureDoc.isPending} />
        )}
        {docs.data?.derived.map((d) => (
          <Pressable key={d.noteId} onPress={() => navigation.navigate('NoteDetail', { id: d.noteId })} accessibilityRole="link">
            <Text style={ui.link}>↳ {d.title}</Text>
          </Pressable>
        ))}
      </View>

      <Comments issueId={id} />

      <Pressable hitSlop={8} accessibilityRole="button"
        onPress={() => Alert.alert('이슈 삭제', `${i.issueKey} 를 삭제할까요?`, [
          { text: '취소', style: 'cancel' },
          { text: '삭제', style: 'destructive', onPress: () => remove.mutate() },
        ])}>
        <Text style={[ui.error, { textAlign: 'center' }]}>이슈 삭제</Text>
      </Pressable>

      <Modal visible={statusSheet} transparent animationType="slide" onRequestClose={() => setStatusSheet(false)}>
        <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setStatusSheet(false)}>
          <View style={[ui.card, { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 32 }]}>
            <Text style={ui.h2}>상태 변경</Text>
            {transitions.data?.length === 0 && <Text style={ui.muted}>옮길 수 있는 상태가 없습니다.</Text>}
            {transitions.data?.map((t) => (
              <Pressable key={t.id} onPress={() => status.mutate(t.id)} style={{ paddingVertical: 12 }} accessibilityRole="button">
                <Text style={[ui.text, { color: t.colorCd ?? colors.text }]}>{t.statusNm}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

function Comments({ issueId }: { issueId: string }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['cira', 'comments', issueId], queryFn: () => getComments(issueId) });
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentResponse | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ['cira', 'comments', issueId] });
  const add = useMutation({
    mutationFn: () => createComment(issueId, { content: text.trim(), parentId: replyTo?.id }),
    onSuccess: () => (setText(''), setReplyTo(null), done()),
    onError,
  });
  const save = useMutation({ mutationFn: () => updateComment(editing!.id, { content: editing!.text.trim() }), onSuccess: () => (setEditing(null), done()), onError });
  const del = useMutation({ mutationFn: deleteComment, onSuccess: done, onError });

  const render = (c: CommentResponse, depth = 0) => (
    <View key={c.id} style={{ marginLeft: depth * 16, paddingVertical: 6, gap: 2, borderTopWidth: depth ? 0 : 1, borderTopColor: colors.line }}>
      <Text style={ui.muted}>{c.author.name} · {c.createdAt.slice(0, 16).replace('T', ' ')}</Text>
      {editing?.id === c.id ? (
        <>
          <TextInput style={ui.input} multiline value={editing.text} onChangeText={(t) => setEditing({ id: c.id, text: t })} />
          <View style={ui.row}>
            <Chip label="저장" on onPress={() => save.mutate()} />
            <Chip label="취소" on={false} onPress={() => setEditing(null)} />
          </View>
        </>
      ) : (
        <Text style={ui.text} selectable>{c.content}</Text>
      )}
      <View style={ui.row}>
        {depth === 0 && <Text style={ui.link} onPress={() => setReplyTo(c)}>답글</Text>}
        <Text style={ui.link} onPress={() => setEditing({ id: c.id, text: c.content })}>수정</Text>
        <Text style={ui.error} onPress={() => Alert.alert('댓글 삭제', '삭제할까요?', [
          { text: '취소', style: 'cancel' },
          { text: '삭제', style: 'destructive', onPress: () => del.mutate(c.id) },
        ])}>삭제</Text>
      </View>
      {c.replies?.map((r) => render(r, depth + 1))}
    </View>
  );

  return (
    <View style={ui.card}>
      <Text style={ui.h2}>댓글 ({list.data?.length ?? 0})</Text>
      {list.data?.map((c) => render(c))}
      {replyTo && <Text style={ui.muted}>↳ {replyTo.author.name} 님에게 답글 · <Text style={ui.link} onPress={() => setReplyTo(null)}>취소</Text></Text>}
      <TextInput style={[ui.input, { minHeight: 60 }]} multiline placeholder="댓글" value={text} onChangeText={setText} accessibilityLabel="댓글" />
      <Button title="등록" disabled={!text.trim()} busy={add.isPending} onPress={() => add.mutate()} />
    </View>
  );
}
