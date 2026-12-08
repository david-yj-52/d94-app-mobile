import { useRef, useState, type ElementRef, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { GoogleSigninButton } from '@react-native-google-signin/google-signin';

import { BrandWordmark } from '../../components/brand/BrandWordmark';
import { Button, colors, Overlay, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { confirmGoogleLink, GOOGLE_WEB_CLIENT_ID, GoogleLinkRequired, login, LoginError, loginWithGoogle, register } from './session';
import { registerProblem } from './validate';

type Input = ElementRef<typeof TextInput>;

/** 로그인·가입 공통 틀: 가로 모드·작은 화면에서 키보드가 올라와도 스크롤로 닿게 */
function AuthForm({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.form}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, inputRef, style, ...props }: TextInputProps & { label: string; inputRef?: Ref<Input> }) {
  return <TextInput ref={inputRef} placeholder={label} accessibilityLabel={label} placeholderTextColor={colors.sub} {...props} style={[ui.input, styles.input, style]} />;
}

function PasswordField(props: TextInputProps & { label: string; inputRef?: Ref<Input> }) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ justifyContent: 'center' }}>
      <Field secureTextEntry={!shown} autoCapitalize="none" {...props} style={{ paddingRight: 64 }} />
      <Pressable onPress={() => setShown((v) => !v)} style={styles.reveal} hitSlop={8} accessibilityRole="button"
        accessibilityLabel={shown ? '비밀번호 숨기기' : '비밀번호 보기'}>
        <Text style={ui.link}>{shown ? '숨기기' : '보기'}</Text>
      </Pressable>
    </View>
  );
}

/** Google 로 계속하기 (가입·로그인 겸용). 같은 이메일 비밀번호 계정이면 비밀번호로 연결 확인 */
function GoogleSection() {
  const [link, setLink] = useState<GoogleLinkRequired | null>(null);
  const [password, setPassword] = useState('');
  const google = useSubmit(async () => {
    try {
      await loginWithGoogle();
    } catch (e) {
      if (!(e instanceof GoogleLinkRequired)) throw e;
      setPassword('');
      setLink(e);
    }
  });
  const confirm = useSubmit(() => confirmGoogleLink(link!.linkToken, password));
  // ponytail: 클라이언트 ID 를 받기 전에는 버튼을 숨긴다 (session.ts GOOGLE_WEB_CLIENT_ID)
  if (!GOOGLE_WEB_CLIENT_ID) return null;

  return (
    <>
      <Text style={[ui.muted, styles.or]}>또는</Text>
      <GoogleSigninButton style={styles.google} size={GoogleSigninButton.Size.Wide} color="light"
        onPress={google.run} disabled={google.busy} accessibilityLabel="Google로 계속하기" />
      {google.error && <Text style={ui.error} accessibilityRole="alert">{google.error}</Text>}
      <Overlay visible={!!link} backdropClose={false} onClose={() => setLink(null)}>
        <Text style={ui.h2}>기존 계정과 연결</Text>
        <Text style={ui.text}>{link?.email} 은(는) 이미 가입된 이메일입니다. 비밀번호를 입력하면 Google 계정이 연결됩니다.</Text>
        <PasswordField label="비밀번호" autoFocus autoComplete="password" textContentType="password" value={password}
          onChangeText={setPassword} returnKeyType="go" onSubmitEditing={password && !confirm.busy ? confirm.run : undefined} />
        {confirm.error && <Text style={ui.error} accessibilityRole="alert">{confirm.error}</Text>}
        <View style={ui.row}>
          <Button title="연결하고 로그인" onPress={confirm.run} disabled={!password} busy={confirm.busy} />
          <Button title="취소" variant="secondary" onPress={() => setLink(null)} />
        </View>
      </Overlay>
    </>
  );
}

function useSubmit(action: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setError(null);
    try {
      await action(); // 성공하면 세션이 바뀌어 이 화면이 사라진다
    } catch (e) {
      setError(e instanceof LoginError ? e.message : '알 수 없는 오류가 발생했습니다.');
      setBusy(false);
    }
  }
  return { error, busy, run };
}

export function LoginScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Login'>) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const pw = useRef<Input>(null);
  const { error, busy, run } = useSubmit(() => login(email.trim(), password));
  const canSubmit = email.trim() !== '' && password !== '' && !busy;

  return (
    <AuthForm>
      <View style={styles.brand}><BrandWordmark /></View>
      <Field label="이메일" autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username"
        value={email} onChangeText={setEmail} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => pw.current?.focus()} />
      <PasswordField label="비밀번호" inputRef={pw} autoComplete="password" textContentType="password" value={password}
        onChangeText={setPassword} returnKeyType="go" onSubmitEditing={canSubmit ? run : undefined} />
      {error && <Text style={ui.error} accessibilityRole="alert">{error}</Text>}
      <Button title="로그인" onPress={run} disabled={!canSubmit} busy={busy} style={styles.submit} />
      <GoogleSection />
      <Pressable onPress={() => navigation.navigate('Register')} style={styles.alt} accessibilityRole="link">
        <Text style={ui.muted}>계정이 없나요? <Text style={ui.link}>회원가입</Text></Text>
      </Pressable>
    </AuthForm>
  );
}

export function RegisterScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Register'>) {
  const [f, setF] = useState({ name: '', email: '', password: '', confirm: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const refs = { email: useRef<Input>(null), password: useRef<Input>(null), confirm: useRef<Input>(null) };
  const { error, busy, run } = useSubmit(() => register(f.name.trim(), f.email.trim(), f.password));
  const problem = registerProblem(f);
  const touched = Object.values(f).some((v) => v !== '');

  return (
    <AuthForm>
      <Text style={[ui.h1, styles.title]}>회원가입</Text>
      <Field label="이름" autoComplete="name" textContentType="name" value={f.name} onChangeText={set('name')}
        returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => refs.email.current?.focus()} />
      <Field label="이메일" inputRef={refs.email} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username"
        value={f.email} onChangeText={set('email')} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => refs.password.current?.focus()} />
      <PasswordField label="비밀번호 (8자 이상)" inputRef={refs.password} autoComplete="new-password" textContentType="newPassword"
        value={f.password} onChangeText={set('password')} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => refs.confirm.current?.focus()} />
      <PasswordField label="비밀번호 확인" inputRef={refs.confirm} autoComplete="new-password" textContentType="newPassword"
        value={f.confirm} onChangeText={set('confirm')} returnKeyType="go" onSubmitEditing={!problem && !busy ? run : undefined} />
      {touched && problem && <Text style={ui.muted}>{problem}</Text>}
      {error && <Text style={ui.error} accessibilityRole="alert">{error}</Text>}
      <Button title="가입하고 시작하기" onPress={run} disabled={!!problem} busy={busy} style={styles.submit} />
      <GoogleSection />
      <Pressable onPress={() => navigation.goBack()} style={styles.alt} accessibilityRole="link">
        <Text style={ui.muted}>이미 계정이 있나요? <Text style={ui.link}>로그인</Text></Text>
      </Pressable>
    </AuthForm>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  // 가로 모드·태블릿에서 입력칸이 화면 끝까지 늘어나지 않게
  form: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 12 },
  brand: { alignItems: 'center', marginBottom: 32 },
  title: { textAlign: 'center', marginBottom: 12 },
  input: { backgroundColor: '#fff', fontSize: 16, paddingVertical: 12, minHeight: 48 },
  reveal: { position: 'absolute', right: 14, minHeight: 44, justifyContent: 'center' },
  submit: { marginTop: 8, minHeight: 48 },
  or: { textAlign: 'center', marginTop: 4 },
  google: { alignSelf: 'stretch', height: 48 },
  alt: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
