import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { BrandWordmark } from '../components/brand/BrandWordmark';
import { logout, useSession } from '../features/auth/session';
import type { RootStackParamList } from '../navigation';

const MODULES: { title: string; desc: string; route: 'InterfaceTest' | 'LifeMetric' | 'Docs' | 'Study' | 'Ayaan' | 'Infra' | 'Cira' }[] = [
  { title: '인터페이스 테스트', desc: 'REST 통신 검증 · PUMP1', route: 'InterfaceTest' },
  { title: 'Docs', desc: '노트 · 폴더 · 지식 검색', route: 'Docs' },
  { title: 'Life Metric', desc: '개인 지표', route: 'LifeMetric' },
  { title: 'PDF 학습', desc: '구조화 뷰어 · 단어장', route: 'Study' },
  { title: 'Ayaan', desc: 'AI 작업 · 사용률', route: 'Ayaan' },
  { title: '인프라', desc: '노드 · 메트릭', route: 'Infra' },
  { title: 'CIRA', desc: '프로젝트 · 이슈 · 보드', route: 'Cira' },
];

const confirmLogout = () =>
  Alert.alert('로그아웃', '로그아웃할까요?', [{ text: '취소', style: 'cancel' }, { text: '로그아웃', style: 'destructive', onPress: logout }]);

export function HomeScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Home'>) {
  const session = useSession();
  const email = session.status === 'signedIn' ? session.email : '';
  // 폭 220 당 1열: 세로 폰 2열, 가로 폰·태블릿 3~4열
  const cols = Math.max(2, Math.min(4, Math.floor(useWindowDimensions().width / 220)));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <BrandWordmark size={28} />
        <View style={styles.account}>
          <Text style={styles.email} numberOfLines={1}>{email}</Text>
          <Pressable onPress={confirmLogout} accessibilityRole="button" hitSlop={8} style={styles.logoutBtn}>
            <Text style={styles.logout}>로그아웃</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.grid}>
        {MODULES.map((m) => (
          <Pressable
            key={m.title}
            style={[styles.card, { width: `${100 / cols - 4}%` }]}
            accessibilityRole="button"
            onPress={() => navigation.navigate(m.route)}
          >
            <Text style={styles.cardTitle}>{m.title}</Text>
            <Text style={styles.cardDesc}>{m.desc}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8fafc' },
  container: { padding: 20, gap: 24, flexGrow: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  account: { alignItems: 'flex-end', flexShrink: 1 },
  email: { color: '#475569', fontSize: 13 },
  logout: { color: '#2563eb', fontSize: 13, fontWeight: '600' },
  logoutBtn: { minHeight: 32, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: {
    flexGrow: 1,
    minHeight: 96,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 6,
  },
  cardTitle: { color: '#0f172a', fontSize: 16, fontWeight: '700' },
  cardDesc: { color: '#64748b', fontSize: 13 },
});
