import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { searchByCql, validateCql } from './api/cql';
import { getNotifications, markAllRead, markRead } from './api/notifications';
import { getProjects } from './api/projects';
import { getDashboard } from './api/reports';
import { deleteFilter, getSavedFilters, searchIssues } from './api/search';
import type { IssueResponse } from './types/issue';

type Props = NativeStackScreenProps<RootStackParamList, 'Cira'>;
type Nav = Props['navigation'];

export function IssueRow({ issue, onPress }: { issue: Pick<IssueResponse, 'issueKey' | 'title' | 'statusNm' | 'priority'>; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 8, gap: 2 }} accessibilityRole="button">
      <View style={ui.between}>
        <Text style={[ui.muted, ui.mono]}>{issue.issueKey}</Text>
        <Text style={ui.muted}>{issue.statusNm ?? ''}{issue.priority ? ` · ${issue.priority}` : ''}</Text>
      </View>
      <Text style={ui.text} numberOfLines={2}>{issue.title}</Text>
    </Pressable>
  );
}

/** 4-1 CIRA 허브: 내 대시보드 · 프로젝트 · 통합 검색 · 알림 */
export function CiraHomeScreen({ navigation }: Props) {
  const [tab, setTab] = useState<'dash' | 'projects' | 'search' | 'noti'>('dash');
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[ui.row, { padding: 12 }]}>
        <Chip label="대시보드" on={tab === 'dash'} onPress={() => setTab('dash')} />
        <Chip label="프로젝트" on={tab === 'projects'} onPress={() => setTab('projects')} />
        <Chip label="검색" on={tab === 'search'} onPress={() => setTab('search')} />
        <Chip label="알림" on={tab === 'noti'} onPress={() => setTab('noti')} />
      </View>
      {tab === 'dash' && <Dashboard nav={navigation} />}
      {tab === 'projects' && <Projects nav={navigation} />}
      {tab === 'search' && <Search nav={navigation} />}
      {tab === 'noti' && <Notifications nav={navigation} />}
    </View>
  );
}

function Dashboard({ nav }: { nav: Nav }) {
  const d = useQuery({ queryKey: ['cira', 'dashboard'], queryFn: getDashboard });
  if (d.isLoading) return <ActivityIndicator />;
  if (!d.data) return <Text style={[ui.error, { padding: 16 }]}>{errorMessage(d.error)}</Text>;
  const sp = d.data.sprintProgress;
  const open = (id: string, key: string) => nav.navigate('CiraIssue', { id, issueKey: key });
  return (
    <ScrollView contentContainerStyle={ui.screen} refreshControl={<RefreshControl refreshing={d.isRefetching} onRefresh={() => { void d.refetch(); }} />}>
      {sp?.sprintName && (
        <View style={ui.card}>
          <Text style={ui.h2}>진행 중 스프린트 · {sp.sprintName}</Text>
          <Text style={ui.text}>완료 {sp.completedIssues} · 진행 {sp.inProgressIssues} · 전체 {sp.totalIssues}</Text>
        </View>
      )}
      <View style={ui.card}>
        <Text style={ui.h2}>나에게 할당 ({d.data.assignedIssues.length})</Text>
        {d.data.assignedIssues.map((i) => (
          <IssueRow key={i.id} issue={{ ...i, statusNm: i.statusNm ?? i.status, priority: i.priority as IssueResponse['priority'] }} onPress={() => open(i.id, i.issueKey)} />
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>다가오는 마감</Text>
        {d.data.upcomingDeadlines.length === 0 && <Text style={ui.muted}>없음</Text>}
        {d.data.upcomingDeadlines.map((i) => (
          <Pressable key={i.id} onPress={() => open(i.id, i.issueKey)} style={ui.between} accessibilityRole="button">
            <Text style={[ui.text, { flex: 1 }]} numberOfLines={1}>{i.issueKey} {i.title}</Text>
            <Text style={{ color: colors.warn, fontSize: 12 }}>{i.dueDate}</Text>
          </Pressable>
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>최근 활동</Text>
        {d.data.recentActivity.slice(0, 20).map((a) => (
          <Text key={a.id} style={ui.muted}>{a.createdAt.slice(5, 16).replace('T', ' ')} · {a.issueKey ?? ''} {a.description}</Text>
        ))}
      </View>
    </ScrollView>
  );
}

function Projects({ nav }: { nav: Nav }) {
  const projects = useQuery({ queryKey: ['cira', 'projects'], queryFn: getProjects });
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      {projects.isLoading && <ActivityIndicator />}
      {projects.data?.map((p) => (
        <Pressable key={p.id} style={ui.card} accessibilityRole="button" onPress={() => nav.navigate('CiraProject', { id: p.id, name: p.name })}>
          <Text style={ui.h2}>{p.name}</Text>
          <Text style={[ui.muted, ui.mono]}>{p.key}{p.projectTypeNm ? ` · ${p.projectTypeNm}` : ''}</Text>
          {!!p.description && <Text style={ui.muted} numberOfLines={2}>{p.description}</Text>}
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Search({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'keyword' | 'cql'>('keyword');
  const [q, setQ] = useState('');
  const filters = useQuery({ queryKey: ['cira', 'saved-filters'], queryFn: getSavedFilters });
  const run = useMutation({
    mutationFn: async (params?: Parameters<typeof searchIssues>[0]) => {
      if (params) return searchIssues(params);
      if (mode === 'cql') {
        const v = await validateCql(q);
        if (!v.valid) throw new Error(`CQL 오류${v.position != null ? ` (${v.position})` : ''}: ${v.error ?? ''}`);
        return searchByCql({ cql: q, size: 50 });
      }
      return searchIssues({ q, size: 50 });
    },
  });
  const removeFilter = useMutation({ mutationFn: deleteFilter, onSuccess: () => qc.invalidateQueries({ queryKey: ['cira', 'saved-filters'] }) });

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>
        <Chip label="키워드" on={mode === 'keyword'} onPress={() => setMode('keyword')} />
        <Chip label="CQL 고급" on={mode === 'cql'} onPress={() => setMode('cql')} />
      </View>
      <TextInput style={[ui.input, mode === 'cql' && ui.mono]} value={q} onChangeText={setQ} autoCapitalize="none"
        placeholder={mode === 'cql' ? 'project = DMOBILE AND status = "To Do"' : '검색어'} onSubmitEditing={() => q.trim() && run.mutate(undefined)}
        accessibilityLabel="검색어" />
      <Button title="검색" disabled={!q.trim()} busy={run.isPending} onPress={() => run.mutate(undefined)} />
      {(filters.data?.length ?? 0) > 0 && (
        <View style={ui.card}>
          <Text style={ui.h2}>저장된 필터</Text>
          {filters.data!.map((f) => (
            <View key={f.id} style={ui.between}>
              <Pressable onPress={() => run.mutate(f.params)} accessibilityRole="button" style={{ flex: 1 }}><Text style={ui.link}>{f.name}</Text></Pressable>
              <Pressable onPress={() => removeFilter.mutate(f.id)} hitSlop={8} accessibilityRole="button"><Text style={ui.error}>삭제</Text></Pressable>
            </View>
          ))}
        </View>
      )}
      {run.error && <Text style={ui.error}>{errorMessage(run.error)}</Text>}
      {run.data && (
        <View style={ui.card}>
          <Text style={ui.h2}>결과 {run.data.totalElements}건</Text>
          {run.data.content.map((i) => <IssueRow key={i.id} issue={i} onPress={() => nav.navigate('CiraIssue', { id: i.id, issueKey: i.issueKey })} />)}
        </View>
      )}
    </ScrollView>
  );
}

function Notifications({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['cira', 'notifications'], queryFn: () => getNotifications(0, 50) });
  const done = () => qc.invalidateQueries({ queryKey: ['cira', 'notifications'] });
  const readOne = useMutation({ mutationFn: markRead, onSuccess: done });
  const readAll = useMutation({ mutationFn: markAllRead, onSuccess: done });

  return (
    <ScrollView contentContainerStyle={ui.screen} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} />}>
      <Button title="모두 읽음" variant="secondary" onPress={() => readAll.mutate()} busy={readAll.isPending} />
      {list.isLoading && <ActivityIndicator />}
      {list.data?.content.length === 0 && <Text style={ui.muted}>알림이 없습니다.</Text>}
      {list.data?.content.map((n) => (
        <Pressable key={n.id} style={[ui.card, !n.isRead && { borderColor: colors.brand }]} accessibilityRole="button"
          onPress={() => {
            if (!n.isRead) readOne.mutate(n.id);
            if (n.issueId) nav.navigate('CiraIssue', { id: n.issueId, issueKey: n.issueKey ?? '' });
          }}>
          <Text style={[ui.text, !n.isRead && { fontWeight: '700' }]}>{n.title}</Text>
          {!!n.body && <Text style={ui.muted}>{n.body}</Text>}
          <Text style={ui.muted}>{n.createdAt.slice(0, 16).replace('T', ' ')}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
