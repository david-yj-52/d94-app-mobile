import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export const colors = {
  bg: '#f8fafc',
  text: '#0f172a',
  sub: '#64748b',
  line: '#e2e8f0',
  brand: '#2563eb',
  danger: '#dc2626',
  warn: '#b45309',
  success: '#16a34a',
};

/** 화면들이 같이 쓰는 기본 스타일 */
export const ui = StyleSheet.create({
  screen: { padding: 16, gap: 14, backgroundColor: colors.bg, flexGrow: 1 },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 },
  h1: { fontSize: 20, fontWeight: '700', color: colors.text },
  h2: { fontSize: 16, fontWeight: '700', color: colors.text },
  text: { fontSize: 14, color: colors.text },
  muted: { fontSize: 12, color: colors.sub },
  error: { fontSize: 13, color: colors.danger },
  link: { fontSize: 13, fontWeight: '600', color: colors.brand },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  mono: { fontFamily: MONO },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 12, color: '#334155' },
  chipTextOn: { color: '#fff' },
  disabled: { opacity: 0.4 },
});

export function Button({
  title,
  onPress,
  disabled,
  busy,
  variant = 'primary',
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={[styles.btn, styles[variant], off && ui.disabled, style]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'secondary' ? colors.brand : '#fff'} />
      ) : (
        <Text style={[styles.btnText, variant === 'secondary' && { color: colors.brand }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** 선택 칩 하나 (세그먼트·필터) */
export function Chip({ label, on, onPress }: { label: ReactNode; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[ui.chip, on && ui.chipOn]}>
      <Text style={[ui.chipText, on && ui.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

// iOS transparent Modal 은 기본이 세로 전용 → 가로에서 열면 화면이 세로로 튄다
const ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'] as const;

/**
 * 반투명 모달 공통: 아래 시트(bottom) 또는 가운데 다이얼로그.
 * 가로 모드에서도 폭 상한·홈 인디케이터 여백·키보드 회피를 한 곳에서 처리한다.
 * backdropClose=false 는 입력 폼처럼 바깥 탭으로 닫히면 안 되는 경우.
 */
export function Overlay({ visible, onClose, bottom, backdropClose = true, children }: {
  visible: boolean;
  onClose: () => void;
  bottom?: boolean;
  backdropClose?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType={bottom ? 'slide' : 'fade'} onRequestClose={onClose} supportedOrientations={ORIENTATIONS}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[styles.backdrop, bottom ? styles.atBottom : styles.atCenter]} onPress={backdropClose ? onClose : undefined}
          accessibilityLabel={backdropClose ? '닫기' : undefined}>
          {/* 카드 안 탭이 배경까지 올라가 닫히지 않게 responder 를 가로챈다 */}
          <View onStartShouldSetResponder={() => true}
            style={[ui.card, styles.panel, bottom && [styles.sheet, { paddingBottom: 16 + insets.bottom }]]}>
            {children}
          </View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center' },
  atBottom: { justifyContent: 'flex-end' },
  atCenter: { justifyContent: 'center', padding: 24 },
  panel: { width: '100%', maxWidth: 560, maxHeight: '90%' },
  sheet: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  btn: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.brand },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.brand },
  danger: { backgroundColor: colors.danger },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
