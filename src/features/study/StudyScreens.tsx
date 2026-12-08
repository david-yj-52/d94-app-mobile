import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { deleteStudyAnnotation, deleteStudyDocument, getStudyAnnotations, getStudyDocuments, reparseStudyDocument } from './api';
import { MARK_BG } from './logic';
import { uploadPdf } from './uploadPdf';

type P<K extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, K>;
const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

// ── 3-1 문서 목록 · 분할 업로드 ──────────────────────────────────────────────

export function StudyListScreen({ navigation }: P<'Study'>) {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<number | null>(null);
  // ponytail: 첫 페이지만 (20건). 문서가 많아지면 무한 스크롤
  const docs = useQuery({
    queryKey: ['study', 'documents'],
    queryFn: () => getStudyDocuments(0),
    // 분석 중인 문서가 있으면 3초마다
    refetchInterval: (q) => (q.state.data?.content.some((d) => d.status === 'PARSING') ? 3000 : false),
  });
  const done = () => qc.invalidateQueries({ queryKey: ['study'] });
  const reparse = useMutation({ mutationFn: reparseStudyDocument, onSuccess: done, onError });
  const remove = useMutation({ mutationFn: deleteStudyDocument, onSuccess: done, onError });

  async function upload() {
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (picked.canceled) return;
    const a = picked.assets[0];
    setProgress(0);
    try {
      await uploadPdf(a.uri, a.name, setProgress);
      done();
    } catch (e) {
      onError(e);
    } finally {
      setProgress(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={ui.screen}
      refreshControl={<RefreshControl refreshing={docs.isRefetching} onRefresh={() => { void docs.refetch(); }} />}>
      <View style={ui.row}>
        <Button title={progress === null ? 'PDF 업로드' : `업로드 중 ${Math.round(progress * 100)}%`} onPress={upload} disabled={progress !== null} />
        <Button title="모든 노트 →" variant="secondary" onPress={() => navigation.navigate('StudyNotes')} />
      </View>
      {docs.isLoading && <ActivityIndicator />}
      {docs.error && <Text style={ui.error}>{errorMessage(docs.error)}</Text>}
      {docs.data?.content.length === 0 && <Text style={ui.muted}>문서가 없습니다. PDF 를 올려 보세요.</Text>}
      {docs.data?.content.map((d) => (
        <Pressable key={d.id} style={ui.card} disabled={d.status !== 'READY'} accessibilityRole="button"
          onPress={() => navigation.navigate('StudyViewer', { id: d.id, title: d.title })}>
          <View style={ui.between}>
            <Text style={[ui.h2, { flex: 1 }]} numberOfLines={2}>{d.title}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: d.status === 'READY' ? '#16a34a' : d.status === 'FAILED' ? colors.danger : colors.warn }}>
              {d.status === 'PARSING' ? '분석 중…' : d.status}
            </Text>
          </View>
          <Text style={ui.muted}>{d.fileName} · {(d.fileSize / 1024 / 1024).toFixed(1)}MB{d.pageCount ? ` · ${d.pageCount}쪽` : ''}</Text>
          {d.failReason && <Text style={ui.error}>{d.failReason}</Text>}
          <View style={ui.row}>
            <Pressable onPress={() => reparse.mutate(d.id)} hitSlop={8} accessibilityRole="button"><Text style={ui.link}>재분석</Text></Pressable>
            <Pressable hitSlop={8} accessibilityRole="button"
              onPress={() => Alert.alert('문서 삭제', `‘${d.title}’과 마킹·노트가 모두 지워집니다.`, [
                { text: '취소', style: 'cancel' },
                { text: '삭제', style: 'destructive', onPress: () => remove.mutate(d.id) },
              ])}>
              <Text style={ui.error}>삭제</Text>
            </Pressable>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

// ── 3-3 노트 모아보기 ──────────────────────────────────────────────────────────

export function StudyNotesScreen({ navigation }: P<'StudyNotes'>) {
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ['study', 'annotations', 'all'], queryFn: () => getStudyAnnotations() });
  const remove = useMutation({ mutationFn: deleteStudyAnnotation, onSuccess: () => qc.invalidateQueries({ queryKey: ['study'] }), onError });

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      {notes.isLoading && <ActivityIndicator />}
      {notes.data?.length === 0 && <Text style={ui.muted}>마킹·노트가 없습니다.</Text>}
      {notes.data?.map((a) => (
        <Pressable key={a.id} style={ui.card} accessibilityRole="button"
          onPress={() => navigation.navigate('StudyViewer', {
            id: a.documentId, title: a.documentTitle,
            sectionId: a.location.pageSectionId ?? undefined, blockKey: a.location.blockKey,
          })}>
          <Text style={ui.muted}>{a.documentTitle} · {a.sectionTitle}</Text>
          <Text style={[ui.text, { backgroundColor: MARK_BG[a.color] }]}>{a.quote}</Text>
          {a.note && <Text style={ui.text}>📝 {a.note}</Text>}
          <Pressable onPress={() => remove.mutate(a.id)} hitSlop={8} accessibilityRole="button"><Text style={ui.error}>삭제</Text></Pressable>
        </Pressable>
      ))}
    </ScrollView>
  );
}
