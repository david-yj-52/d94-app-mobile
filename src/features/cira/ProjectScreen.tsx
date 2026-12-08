import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { getIssueTypes } from '../docs/api';
import { getBoardDetail, getBoards, moveIssue } from './api/boards';
import { createIssue, getIssues } from './api/issues';
import { addIssueToSprint, completeSprint, createSprint, getBacklog, getSprints, startSprint } from './api/sprints';
import { IssueRow } from './CiraHomeScreen';
import { InfoTab, ReportsTab, VersionsTab, WikiTab } from './ProjectTabs';
import type { BoardIssueResponse } from './types/board';
import type { Priority } from './types/issue';
import type { SprintResponse } from './types/sprint';

type Props = NativeStackScreenProps<RootStackParamList, 'CiraProject'>;
export type Nav = Props['navigation'];
const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

const TABS = [
  ['issues', '이슈'],
  ['board', '보드'],
  ['sprints', '스프린트'],
  ['versions', '버전·마일스톤'],
  ['wiki', '위키'],
  ['info', '정보'],
  ['reports', '리포트'],
] as const;
type Tab = (typeof TABS)[number][0];

/** 4-2~4-6 프로젝트 상세: 상단 스크롤 탭 */
export function ProjectScreen({ route, navigation }: Props) {
  const { id } = route.params;
  const [tab, setTab] = useState<Tab>('issues');
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[ui.row, { padding: 12, flexWrap: 'nowrap' }]}>
          {TABS.map(([k, label]) => <Chip key={k} label={label} on={tab === k} onPress={() => setTab(k)} />)}
        </ScrollView>
      </View>
      {tab === 'issues' && <IssuesTab projectId={id} nav={navigation} />}
      {tab === 'board' && <BoardTab projectId={id} nav={navigation} />}
      {tab === 'sprints' && <SprintsTab projectId={id} nav={navigation} />}
      {tab === 'versions' && <VersionsTab projectId={id} />}
      {tab === 'wiki' && <WikiTab projectId={id} />}
      {tab === 'info' && <InfoTab projectId={id} />}
      {tab === 'reports' && <ReportsTab projectId={id} />}
    </View>
  );
}

// ── 이슈 목록 + 생성 ───────────────────────────────────────────────────────────

const PRIORITIES: Priority[] = ['HIGHEST', 'HIGH', 'MEDIUM', 'LOW', 'LOWEST'];
const PAGE = 30;

function IssuesTab({ projectId, nav }: { projectId: string; nav: Nav }) {
  const [keyword, setKeyword] = useState('');
  const [priority, setPriority] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [size, setSize] = useState(PAGE);
  const [creating, setCreating] = useState(false);
  const issues = useQuery({
    queryKey: ['cira', 'issues', projectId, { keyword, priority, size }],
    queryFn: () => getIssues(projectId, { keyword: keyword || undefined, priority: priority || undefined, size, sort: 'modifiedAt,desc' }),
  });
  // ponytail: 상태 필터는 받은 목록 안에서 (서버 status 필터는 상태 id 목록이 필요). 대량이면 서버 필터로
  const statuses = [...new Set(issues.data?.content.map((i) => i.statusNm).filter(Boolean) as string[])];
  const shown = issues.data?.content.filter((i) => !status || i.statusNm === status) ?? [];

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="키워드" value={keyword} onChangeText={setKeyword} accessibilityLabel="이슈 키워드" />
        <Button title="+ 이슈" onPress={() => setCreating(true)} />
      </View>
      <View style={ui.row}>
        <Chip label="모든 우선순위" on={!priority} onPress={() => setPriority('')} />
        {PRIORITIES.map((p) => <Chip key={p} label={p} on={priority === p} onPress={() => setPriority(p)} />)}
      </View>
      {statuses.length > 1 && (
        <View style={ui.row}>
          <Chip label="모든 상태" on={!status} onPress={() => setStatus('')} />
          {statuses.map((s) => <Chip key={s} label={s} on={status === s} onPress={() => setStatus(s)} />)}
        </View>
      )}
      {issues.isLoading && <ActivityIndicator />}
      {issues.error && <Text style={ui.error}>{errorMessage(issues.error)}</Text>}
      <View style={ui.card}>
        <Text style={ui.muted}>{issues.data?.totalElements ?? 0}건</Text>
        {shown.map((i) => <IssueRow key={i.id} issue={i} onPress={() => nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey })} />)}
        {(issues.data?.totalElements ?? 0) > size && <Button title="더 보기" variant="secondary" onPress={() => setSize((s) => s + PAGE)} />}
      </View>
      {creating && <IssueCreateModal projectId={projectId} onClose={() => setCreating(false)}
        onCreated={(i) => (setCreating(false), nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey }))} />}
    </ScrollView>
  );
}

function IssueCreateModal({ projectId, onClose, onCreated }: { projectId: string; onClose: () => void; onCreated: (i: { id: string; issueKey: string }) => void }) {
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ['cira', 'issue-types'], queryFn: getIssueTypes });
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [typeId, setTypeId] = useState('');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const create = useMutation({
    mutationFn: () => createIssue(projectId, { title: title.trim(), content: content || undefined, issueTypeId: typeId || undefined, priority }),
    onSuccess: (i) => (qc.invalidateQueries({ queryKey: ['cira'] }), onCreated(i)),
    onError,
  });
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
        <View style={ui.between}>
          <Text style={ui.h1}>새 이슈</Text>
          <Pressable onPress={onClose} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
        </View>
        <TextInput style={ui.input} placeholder="제목" value={title} onChangeText={setTitle} accessibilityLabel="제목" />
        <View style={ui.row}>{types.data?.map((t) => <Chip key={t.id} label={t.typeNm} on={typeId === t.id} onPress={() => setTypeId(t.id)} />)}</View>
        <View style={ui.row}>{PRIORITIES.map((p) => <Chip key={p} label={p} on={priority === p} onPress={() => setPriority(p)} />)}</View>
        <TextInput style={[ui.input, { minHeight: 140, textAlignVertical: 'top' }]} multiline placeholder="본문 (Markdown)" value={content}
          onChangeText={setContent} accessibilityLabel="본문" />
        <Button title="생성" disabled={!title.trim()} busy={create.isPending} onPress={() => create.mutate()} />
      </ScrollView>
    </Modal>
  );
}

// ── 4-3 칸반: 컬럼 가로 페이저 + 바텀시트 이동 ─────────────────────────────────

function BoardTab({ projectId, nav }: { projectId: string; nav: Nav }) {
  const qc = useQueryClient();
  const { width } = useWindowDimensions();
  const boards = useQuery({ queryKey: ['cira', 'boards', projectId], queryFn: () => getBoards(projectId) });
  const [boardId, setBoardId] = useState<string | null>(null);
  const bid = boardId ?? boards.data?.[0]?.id;
  const board = useQuery({ queryKey: ['cira', 'board', bid], queryFn: () => getBoardDetail(bid!), enabled: !!bid });
  const [moving, setMoving] = useState<BoardIssueResponse | null>(null);
  // DnD 대신 롱프레스/이동 버튼 → 컬럼 선택 (모바일 오동작 방지)
  const move = useMutation({
    mutationFn: (targetColumnId: string) => moveIssue(bid!, moving!.id, { targetColumnId }),
    onSuccess: (d) => (qc.setQueryData(['cira', 'board', bid], d), setMoving(null), qc.invalidateQueries({ queryKey: ['cira', 'issue'] })),
    onError,
  });

  if (boards.isLoading || board.isLoading) return <ActivityIndicator style={{ marginTop: 24 }} />;
  if (!bid) return <Text style={[ui.muted, { padding: 16 }]}>보드가 없습니다.</Text>;
  const cols = board.data?.columns.slice().sort((a, b) => a.sortOrd - b.sortOrd) ?? [];

  return (
    <View style={{ flex: 1 }}>
      {(boards.data?.length ?? 0) > 1 && (
        <ScrollView horizontal contentContainerStyle={[ui.row, { paddingHorizontal: 12, flexWrap: 'nowrap' }]}>
          {boards.data!.map((b) => <Chip key={b.id} label={b.boardNm} on={bid === b.id} onPress={() => setBoardId(b.id)} />)}
        </ScrollView>
      )}
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
        {cols.map((c) => (
          <ScrollView key={c.id} style={{ width }} contentContainerStyle={{ padding: 12, gap: 8 }}>
            <View style={ui.between}>
              <Text style={[ui.h2, { color: c.colorCd ?? colors.text }]}>{c.columnNm}</Text>
              <Text style={[ui.muted, c.wipLimit && c.issues.length > c.wipLimit ? { color: colors.danger } : null]}>
                {c.issues.length}{c.wipLimit ? ` / ${c.wipLimit}` : ''} · {cols.indexOf(c) + 1}/{cols.length}
              </Text>
            </View>
            {c.issues.map((i) => (
              <Pressable key={i.id} style={ui.card} accessibilityRole="button" accessibilityHint="길게 눌러 컬럼 이동"
                onPress={() => nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey })} onLongPress={() => setMoving(i)}>
                <View style={ui.between}>
                  <Text style={[ui.muted, ui.mono]}>{i.issueKey}</Text>
                  <Text style={ui.link} onPress={() => setMoving(i)}>이동</Text>
                </View>
                <Text style={ui.text}>{i.title}</Text>
                <Text style={ui.muted}>{i.issueTypeNm ?? ''}{i.priority ? ` · ${i.priority}` : ''}{i.assignee ? ` · ${i.assignee.name}` : ''}</Text>
              </Pressable>
            ))}
            {c.issues.length === 0 && <Text style={ui.muted}>비어 있음</Text>}
          </ScrollView>
        ))}
      </ScrollView>
      <Modal visible={!!moving} transparent animationType="slide" onRequestClose={() => setMoving(null)}>
        <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setMoving(null)}>
          <View style={[ui.card, { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingBottom: 32 }]}>
            <Text style={ui.h2}>{moving?.issueKey} 이동</Text>
            {cols.map((c) => (
              <Pressable key={c.id} disabled={move.isPending} onPress={() => move.mutate(c.id)} style={{ paddingVertical: 12 }} accessibilityRole="button">
                <Text style={[ui.text, c.issues.some((x) => x.id === moving?.id) && { color: colors.sub }]}>{c.columnNm}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// ── 4-4 스프린트 · 백로그 ──────────────────────────────────────────────────────

function SprintsTab({ projectId, nav }: { projectId: string; nav: Nav }) {
  const qc = useQueryClient();
  const sprints = useQuery({ queryKey: ['cira', 'sprints', projectId], queryFn: () => getSprints(projectId) });
  const backlog = useQuery({ queryKey: ['cira', 'backlog', projectId], queryFn: () => getBacklog(projectId) });
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [completing, setCompleting] = useState<SprintResponse | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ['cira'] });

  const create = useMutation({ mutationFn: () => createSprint(projectId, { sprintNm: name.trim() }), onSuccess: () => (setName(''), done()), onError });
  const start = useMutation({ mutationFn: startSprint, onSuccess: done, onError });
  const complete = useMutation({
    mutationFn: (a: { id: string; nextSprintId?: string }) =>
      completeSprint(a.id, { incompleteIssueAction: a.nextSprintId ? 'NEXT_SPRINT' : 'BACKLOG', nextSprintId: a.nextSprintId }),
    onSuccess: () => (setCompleting(null), done()),
    onError,
  });
  const assign = useMutation({ mutationFn: (a: { sprintId: string; issueId: string }) => addIssueToSprint(a.sprintId, a.issueId), onSuccess: done, onError });

  const order = { Active: 0, Planned: 1, Completed: 2 } as const;
  const list = (sprints.data ?? []).slice().sort((a, b) => order[a.sprintStat] - order[b.sprintStat]);
  const planned = list.filter((s) => s.sprintStat === 'Planned');

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="새 스프린트 이름" value={name} onChangeText={setName} accessibilityLabel="새 스프린트 이름" />
        <Button title="생성" disabled={!name.trim()} busy={create.isPending} onPress={() => create.mutate()} />
      </View>
      {list.map((s) => (
        <SprintCard key={s.id} sprint={s} open={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} nav={nav}
          onStart={() => start.mutate(s.id)} onComplete={() => setCompleting(s)} />
      ))}
      <View style={ui.card}>
        <Text style={ui.h2}>백로그 ({backlog.data?.totalElements ?? 0})</Text>
        {backlog.data?.content.map((i) => (
          <View key={i.id}>
            <IssueRow issue={i} onPress={() => nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey })} />
            <View style={ui.row}>
              {list.filter((s) => s.sprintStat !== 'Completed').map((s) => (
                <Chip key={s.id} label={`→ ${s.sprintNm}`} on={false} onPress={() => assign.mutate({ sprintId: s.id, issueId: i.id })} />
              ))}
            </View>
          </View>
        ))}
      </View>
      <Modal visible={!!completing} transparent animationType="fade" onRequestClose={() => setCompleting(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={ui.card}>
            <Text style={ui.h2}>{completing?.sprintNm} 완료</Text>
            <Text style={ui.text}>미완료 이슈를 어디로 옮길까요?</Text>
            <Button title="백로그로" busy={complete.isPending} onPress={() => complete.mutate({ id: completing!.id })} />
            {planned.map((p) => (
              <Button key={p.id} title={`다음 스프린트: ${p.sprintNm}`} variant="secondary" busy={complete.isPending}
                onPress={() => complete.mutate({ id: completing!.id, nextSprintId: p.id })} />
            ))}
            <Button title="취소" variant="secondary" onPress={() => setCompleting(null)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function SprintCard({ sprint: s, open, onToggle, onStart, onComplete, nav }: {
  sprint: SprintResponse; open: boolean; onToggle: () => void; onStart: () => void; onComplete: () => void; nav: Nav;
}) {
  const issues = useQuery({
    queryKey: ['cira', 'issues', s.projectId, { sprintId: s.id }],
    queryFn: async () => (await getIssues(s.projectId, { sprintId: s.id, size: 100 })).content,
    enabled: open,
  });
  return (
    <View style={ui.card}>
      <Pressable onPress={onToggle} style={ui.between} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={ui.h2}>{open ? '▾' : '▸'} {s.sprintNm}</Text>
        <Text style={{ fontSize: 12, fontWeight: '700', color: s.sprintStat === 'Active' ? colors.brand : colors.sub }}>{s.sprintStat}</Text>
      </Pressable>
      <Text style={ui.muted}>{s.startDt?.slice(0, 10) ?? '-'} ~ {s.endDt?.slice(0, 10) ?? '-'}{s.goal ? ` · ${s.goal}` : ''}</Text>
      {s.sprintStat === 'Planned' && <Chip label="시작" on={false} onPress={onStart} />}
      {s.sprintStat === 'Active' && <Chip label="완료" on={false} onPress={onComplete} />}
      {open && issues.isLoading && <ActivityIndicator />}
      {open && issues.data?.map((i) => <IssueRow key={i.id} issue={i} onPress={() => nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey })} />)}
      {open && issues.data?.length === 0 && <Text style={ui.muted}>이슈 없음</Text>}
    </View>
  );
}
