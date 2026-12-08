import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';

import { LoginScreen } from './features/auth/LoginScreen';
import { restoreSession, useSession } from './features/auth/session';
import { HomeScreen } from './screens/HomeScreen';
import { InterfaceTestScreen } from './features/interfaceTest/InterfaceTestScreen';
import { LifeMetricScreen, MetricCreateScreen } from './features/lifeMetric/LifeMetricScreen';
import { MetricDetailScreen } from './features/lifeMetric/MetricDetailScreen';
import { StudyListScreen, StudyNotesScreen } from './features/study/StudyScreens';
import { StudyViewerScreen } from './features/study/StudyViewerScreen';
import { AyaanDashboardScreen, AyaanSettingsScreen, AyaanSetupScreen, AyaanTaskDetailScreen, AyaanTasksScreen } from './features/ayaan/AyaanScreens';
import { InfraNodeScreen, InfraScreen } from './features/infra/InfraScreens';
import { CiraHomeScreen } from './features/cira/CiraHomeScreen';
import { ProjectScreen } from './features/cira/ProjectScreen';
import { IssueDetailScreen } from './features/cira/IssueDetailScreen';
import { DocsFoldersScreen, DocsHomeScreen, DocsTasksScreen, NoteDetailScreen } from './features/docs/DocsScreens';

export type RootStackParamList = {
  Login: undefined;
  Home: undefined;
  ComingSoon: { title: string; step: number };
  InterfaceTest: undefined;
  LifeMetric: undefined;
  MetricCreate: undefined;
  MetricDetail: { id: string; name: string };
  Docs: undefined;
  DocsFolders: { scope: string };
  NoteDetail: { id: string; edit?: boolean };
  DocsTasks: undefined;
  Study: undefined;
  StudyViewer: { id: string; title: string; sectionId?: string; blockKey?: string };
  StudyNotes: undefined;
  Ayaan: undefined;
  AyaanTasks: undefined;
  AyaanTaskDetail: { id: string };
  AyaanSettings: undefined;
  AyaanSetup: undefined;
  Infra: undefined;
  InfraNode: { nodeKey: string; name: string };
  Cira: undefined;
  CiraProject: { id: string; name: string };
  CiraIssue: { id: string; issueKey: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function ComingSoonScreen({ route }: NativeStackScreenProps<RootStackParamList, 'ComingSoon'>) {
  return (
    <View style={styles.center}>
      <Text style={styles.soon}>준비 중 (Step {route.params.step} 예정)</Text>
    </View>
  );
}

/** Auth Gate: 세션 상태로 화면 묶음을 바꾼다 → 로그아웃·refresh 실패 시 스택이 자동으로 초기화된다 */
export function RootNavigator() {
  const session = useSession();
  useEffect(() => {
    restoreSession();
  }, []);

  if (session.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        {session.status === 'signedIn' ? (
          <>
            <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
            <Stack.Screen name="ComingSoon" component={ComingSoonScreen} options={({ route }) => ({ title: route.params.title })} />
            <Stack.Screen name="InterfaceTest" component={InterfaceTestScreen} options={{ title: '인터페이스 테스트' }} />
            <Stack.Screen name="LifeMetric" component={LifeMetricScreen} options={{ title: 'Life Metric' }} />
            <Stack.Screen name="MetricCreate" component={MetricCreateScreen} options={{ title: '새 지표' }} />
            <Stack.Screen name="MetricDetail" component={MetricDetailScreen} options={({ route }) => ({ title: route.params.name })} />
            <Stack.Screen name="Docs" component={DocsHomeScreen} options={{ title: 'Docs' }} />
            <Stack.Screen name="DocsFolders" component={DocsFoldersScreen} options={{ title: '폴더', presentation: 'modal' }} />
            <Stack.Screen name="NoteDetail" component={NoteDetailScreen} options={{ title: '노트' }} />
            <Stack.Screen name="DocsTasks" component={DocsTasksScreen} options={{ title: 'Task 모아보기' }} />
            <Stack.Screen name="Study" component={StudyListScreen} options={{ title: 'PDF 학습' }} />
            <Stack.Screen name="StudyViewer" component={StudyViewerScreen} options={({ route }) => ({ title: route.params.title })} />
            <Stack.Screen name="StudyNotes" component={StudyNotesScreen} options={{ title: '모든 노트' }} />
            <Stack.Screen name="Ayaan" component={AyaanDashboardScreen} options={{ title: 'Ayaan' }} />
            <Stack.Screen name="AyaanTasks" component={AyaanTasksScreen} options={{ title: '작업' }} />
            <Stack.Screen name="AyaanTaskDetail" component={AyaanTaskDetailScreen} options={{ title: '작업 상세' }} />
            <Stack.Screen name="AyaanSettings" component={AyaanSettingsScreen} options={{ title: 'Ayaan 설정' }} />
            <Stack.Screen name="AyaanSetup" component={AyaanSetupScreen} options={{ title: 'Ayaan 셋업' }} />
            <Stack.Screen name="Infra" component={InfraScreen} options={{ title: '인프라' }} />
            <Stack.Screen name="InfraNode" component={InfraNodeScreen} options={({ route }) => ({ title: route.params.name })} />
            <Stack.Screen name="Cira" component={CiraHomeScreen} options={{ title: 'CIRA' }} />
            <Stack.Screen name="CiraProject" component={ProjectScreen} options={({ route }) => ({ title: route.params.name })} />
            <Stack.Screen name="CiraIssue" component={IssueDetailScreen} options={({ route }) => ({ title: route.params.issueKey || '이슈' })} />
          </>
        ) : (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },
  soon: { color: '#64748b', fontSize: 15 },
});
