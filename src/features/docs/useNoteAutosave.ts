// d94-web components/docs/useNoteAutosave.ts + lib/docs/drafts.ts 포팅. IndexedDB → AsyncStorage (노트 본문이라 비밀 아님)
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';

import { errorMessage } from '../../shared/api';
import { updateNote } from './api';
import type { Note } from './logic';

export interface NoteDraft {
  noteId: string;
  title: string;
  content: string;
  /** 초안을 만들 때 서버 버전 */
  baseVersion: number;
  savedAt: number;
}

const draftKey = (noteId: string) => `d94.docs.draft.${noteId}`;
export const loadDraft = async (noteId: string): Promise<NoteDraft | null> => {
  const raw = await AsyncStorage.getItem(draftKey(noteId)).catch(() => null);
  return raw ? (JSON.parse(raw) as NoteDraft) : null;
};
const saveDraft = (d: NoteDraft) => AsyncStorage.setItem(draftKey(d.noteId), JSON.stringify(d)).catch(() => undefined);
export const deleteDraft = (noteId: string) => AsyncStorage.removeItem(draftKey(noteId)).catch(() => undefined);

/** saved 저장됨 · pending 입력 중 · saving 저장 중 · offline 못 보냄(초안 보관, 10초 뒤 재시도) · conflict 다른 곳에서 수정됨 · error 거절됨 */
export type SaveState = 'saved' | 'pending' | 'saving' | 'offline' | 'conflict' | 'error';

export const SAVE_LABEL: Record<SaveState, string> = {
  saved: '저장됨',
  pending: '입력 중…',
  saving: '저장 중…',
  offline: '오프라인 — 초안 보관 중',
  conflict: '다른 곳에서 수정됨 — 자동 저장 중지',
  error: '저장 실패',
};

const DEBOUNCE_MS = 1500;
const RETRY_MS = 10_000;

/**
 * 입력이 멈추고 1.5초 뒤 서버에 저장한다. 저장 중에 또 입력하면 끝난 뒤 이어서 저장(요청은 항상 하나씩).
 * 바뀔 때마다 로컬 초안도 남기고, 서버 저장이 그 내용까지 성공하면 초안을 지운다. 버전은 응답으로 따라간다.
 */
export function useNoteAutosave(note: Note, onError: (message: string) => void) {
  const qc = useQueryClient();
  const [state, setState] = useState<SaveState>('saved');
  const version = useRef(note.version);
  const latest = useRef({ title: note.title, content: note.content });
  const savedKey = useRef(JSON.stringify(latest.current));
  const inFlight = useRef(false);
  const again = useRef(false);
  const stopped = useRef(false); // 409 이후 자동 저장 중지
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const draftTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (stopped.current) return false;
    const snap = { ...latest.current };
    const key = JSON.stringify(snap);
    if (key === savedKey.current) {
      setState('saved');
      return true;
    }
    if (inFlight.current) {
      again.current = true;
      return false;
    }
    inFlight.current = true;
    setState('saving');
    try {
      const res = await updateNote(note.id, { ...snap, version: version.current });
      version.current = res.version;
      savedKey.current = key;
      qc.setQueryData(['docs', 'note', note.id], res);
      qc.invalidateQueries({ queryKey: ['docs', 'notes'] });
      if (JSON.stringify(latest.current) === key) {
        setState('saved');
        void deleteDraft(note.id);
      }
      return true;
    } catch (e) {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined;
      const code = axios.isAxiosError(e) ? (e.response?.data as { code?: string } | undefined)?.code : undefined;
      if (code === 'DOCS_VERSION_CONFLICT') {
        stopped.current = true;
        setState('conflict');
      } else if (status && status >= 400 && status < 500) {
        setState('error');
        onErrorRef.current(errorMessage(e));
      } else {
        setState('offline'); // 네트워크·5xx: 초안은 이미 있으니 잠시 뒤 다시
        timer.current = setTimeout(() => void flush(), RETRY_MS);
      }
      return false;
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        timer.current = setTimeout(() => void flush(), 300);
      }
    }
  }, [note.id, qc]);

  /** 제목·본문이 바뀔 때마다 부른다 */
  const change = useCallback(
    (title: string, content: string) => {
      latest.current = { title, content };
      setState((s) => (s === 'conflict' ? s : 'pending'));
      clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(
        () => void saveDraft({ noteId: note.id, title, content, baseVersion: version.current, savedAt: Date.now() }),
        300,
      );
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), DEBOUNCE_MS);
    },
    [flush, note.id],
  );

  // 화면을 떠날 때 남은 입력을 보낸다 (실패해도 초안은 남는다)
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      void flush();
    },
    [flush],
  );

  return { state, change, flush };
}
