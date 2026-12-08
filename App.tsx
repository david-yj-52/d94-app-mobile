import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { RootNavigator } from './src/navigation';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        {/* 위쪽 inset 은 네이티브 헤더(또는 헤더 없는 화면 자신)가 맡는다. 가로 모드 노치는 좌우로 막는다 */}
        <SafeAreaView style={{ flex: 1, backgroundColor: '#f8fafc' }} edges={['left', 'right', 'bottom']}>
          <StatusBar style="dark" />
          <RootNavigator />
        </SafeAreaView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
