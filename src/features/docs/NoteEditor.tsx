import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useQuery } from '@tanstack/react-query';

import { errorMessage } from '../../shared/api';
import { colors, ui } from '../../shared/ui';
import { getNoteTitles, uploadDocsImage } from './api';
import { docsImageMarkdown, type Note } from './logic';
import { deleteDraft, loadDraft, SAVE_LABEL, useNoteAutosave, type NoteDraft } from './useNoteAutosave';

/** 커서 앞 `[[부분제목` (닫히지 않은 것) */
const linkQueryAt = (text: string, caret: number) => /\[\[([^[\]\n]*)$/.exec(text.slice(0, caret))?.[1] ?? null;

export function NoteEditor({ note }: { note: Note }) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  // 커서는 비제어로 두고, 끼워 넣은 직후에만 한 번 지정한다 (제어형 selection 은 multiline 에서 커서가 튄다)
  const [sel, setSel] = useState({ start: note.content.length, end: note.content.length });
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>();
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [uploading, setUploading] = useState(false);
  const caretRef = useRef(sel);
  caretRef.current = sel;
  const { state, change } = useNoteAutosave(note, (m) => Alert.alert('저장 실패', m));

  // 서버보다 새 초안이 남아 있으면 복원/버리기 배너
  useEffect(() => {
    loadDraft(note.id).then((d) => {
      if (d && (d.title !== note.title || d.content !== note.content)) setDraft(d);
    });
  }, [note.id, note.title, note.content]);

  const edit = (t: string, c: string) => {
    setTitle(t);
    setContent(c);
    change(t, c);
  };

  /** 커서 위치에 끼워 넣기 (선택 영역은 대체) */
  const insert = (text: string, replaceBefore = 0) => {
    const { start, end } = caretRef.current;
    const from = start - replaceBefore;
    const next = content.slice(0, from) + text + content.slice(end);
    const caret = from + text.length;
    setSel({ start: caret, end: caret });
    setForced({ start: caret, end: caret });
    edit(title, next);
  };

  /** 줄 머리에 붙이기 (#, - [ ]) */
  const prefixLine = (prefix: string) => {
    const lineStart = content.lastIndexOf('\n', caretRef.current.start - 1) + 1;
    const next = content.slice(0, lineStart) + prefix + content.slice(lineStart);
    const caret = caretRef.current.start + prefix.length;
    setSel({ start: caret, end: caret });
    setForced({ start: caret, end: caret });
    edit(title, next);
  };

  const q = linkQueryAt(content, sel.start);
  const titles = useQuery({
    queryKey: ['docs', 'titles', q],
    queryFn: () => getNoteTitles(q ?? ''),
    enabled: q !== null && q.length > 0,
  });

  async function pickImage() {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled) return;
    setUploading(true);
    try {
      // 서버 한도 1MB 안쪽으로: 긴 변 1600px, JPEG 0.8
      const a = picked.assets[0];
      const resize = a.width >= a.height ? { width: Math.min(a.width, 1600) } : { height: Math.min(a.height, 1600) };
      const small = await manipulateAsync(a.uri, [{ resize }], { compress: 0.8, format: SaveFormat.JPEG });
      const { id } = await uploadDocsImage(small.uri);
      insert(`\n${docsImageMarkdown(id)}\n`);
    } catch (e) {
      Alert.alert('이미지 업로드 실패', errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  const Tool = ({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) => (
    <Pressable onPress={onPress} style={[ui.chip, { paddingHorizontal: 12 }]} accessibilityRole="button" accessibilityLabel={a11y}>
      <Text style={[ui.chipText, { fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      {draft && (
        <View style={{ backgroundColor: '#fef3c7', padding: 10, gap: 6 }}>
          <Text style={ui.text}>저장되지 않은 초안이 있습니다 ({new Date(draft.savedAt).toLocaleString('ko-KR')}).</Text>
          <View style={ui.row}>
            <Pressable onPress={() => (edit(draft.title, draft.content), setDraft(null))} accessibilityRole="button">
              <Text style={ui.link}>복원</Text>
            </Pressable>
            <Pressable onPress={() => (deleteDraft(note.id), setDraft(null))} accessibilityRole="button">
              <Text style={ui.error}>버리기</Text>
            </Pressable>
          </View>
        </View>
      )}
      <View style={[ui.between, { paddingHorizontal: 16, paddingTop: 8 }]}>
        <Text style={[ui.muted, state === 'conflict' || state === 'error' ? { color: colors.danger } : null]}>{SAVE_LABEL[state]}</Text>
        {uploading && <ActivityIndicator size="small" />}
      </View>
      <TextInput style={[ui.h1, { paddingHorizontal: 16, paddingVertical: 8 }]} value={title} placeholder="제목"
        onChangeText={(t) => edit(t, content)} editable={state !== 'conflict'} accessibilityLabel="제목" />
      <TextInput
        style={[ui.text, ui.mono, { flex: 1, paddingHorizontal: 16, textAlignVertical: 'top', fontSize: 15 }]}
        multiline
        autoCapitalize="none"
        value={content}
        selection={forced}
        onSelectionChange={(e) => {
          setSel(e.nativeEvent.selection);
          setForced(undefined);
        }}
        onChangeText={(c) => edit(title, c)}
        editable={state !== 'conflict'}
        accessibilityLabel="본문"
      />
      {q !== null && (titles.data?.length ?? 0) > 0 && (
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={[ui.row, { padding: 8 }]}>
          {titles.data!.slice(0, 10).map((t) => (
            <Pressable key={t} style={ui.chip} onPress={() => insert(`${t}]]`, q.length)} accessibilityRole="button">
              <Text style={ui.chipText}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <ScrollView horizontal keyboardShouldPersistTaps="always"
        contentContainerStyle={[ui.row, { padding: 8, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: '#fff' }]}>
        <Tool label="#" a11y="제목 줄" onPress={() => prefixLine('# ')} />
        <Tool label="☐" a11y="체크박스" onPress={() => prefixLine('- [ ] ')} />
        <Tool label="[[" a11y="노트 링크" onPress={() => insert('[[')} />
        <Tool label="🖼" a11y="이미지 첨부" onPress={pickImage} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
