// Hermes 에는 crypto.subtle 이 없다 → 가장 먼저 네이티브 WebCrypto 를 globalThis.crypto 에 꽂는다 (로그인 암호화용)
import { install } from 'react-native-quick-crypto';
install();

import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
