# David 94 Mobile

Android와 iOS를 함께 지원하는 Expo + React Native 앱입니다. 웹 프로젝트(`d94-web`)와 분리된 앱이며, 백엔드 API와 도메인 계약을 공유하는 방향으로 확장합니다.

## 시작

개발용 앱은 처음 한 번만 에뮬레이터에 빌드·설치합니다.

```bash
npx eas-cli@latest build --platform android --profile development
```

빌드 완료 링크에서 APK를 받아 에뮬레이터에 설치합니다. 이후 일상 개발은 아래처럼 Metro를 실행하고 코드를 저장하면 Fast Refresh로 화면이 갱신됩니다.

```bash
npx expo start --dev-client
```

실행 중인 에뮬레이터에서 터미널의 `a` 키를 누르면 개발용 앱이 열립니다. TypeScript/JavaScript 화면 코드만 바꿀 때는 APK를 다시 빌드할 필요가 없습니다. 네이티브 모듈이나 `app.json` 설정을 바꾸면 개발용 앱을 다시 빌드해야 합니다. iOS 네이티브 빌드와 시뮬레이터 실행은 macOS 환경이 필요합니다.

### 로컬 빌드 (EAS 대기열 없이)

Android Studio·SDK(`~/Library/Android/sdk`, `ANDROID_HOME`)가 있으면 이 Mac에서 바로 빌드해 에뮬레이터나 USB 연결 폰에 설치한다. 첫 빌드 약 10분, 이후 Gradle 캐시로 수 분.

```bash
npm run android                       # = expo run:android (android/ 생성 → 빌드 → 설치)
npx expo run:android --device         # 연결된 기기 선택
npx expo start --dev-client           # 이후 JS 수정은 Metro + Fast Refresh
```

`android/` 는 `app.json` 에서 생성되는 폴더라 커밋하지 않는다. 로컬 빌드는 debug 키로 서명되므로 EAS 빌드 앱을 덮어쓸 수 없고(먼저 삭제), Google 로그인에는 debug 키 SHA-1 로 Android 클라이언트를 따로 등록해야 한다(아래).

## 폴더 구성

```text
src/
  screens/             화면 (현재 HomeScreen)
  components/brand/    브랜드 공통 UI
  features/            기능 단위 모듈 (auth, projects, issues 등)
  navigation/          화면 이동과 탭 구성
  shared/
    api/               API 클라이언트와 공통 요청 처리
    config/            환경 설정
    theme/             색상, 간격, 타이포그래피 토큰
  types/               앱 공통 타입
```

기능이 늘면 화면·API·상태를 `features/<기능>/` 아래로 모으고, 여러 기능이 공유하는 요소만 `shared/`에 둡니다. 웹 전용 UI(CSS, DOM, Next.js 컴포넌트)는 재사용하지 않고, 검증된 도메인 타입과 순수 로직은 별도 공유 패키지로 분리할 수 있습니다.

## 빌드와 배포

EAS Build로 Android 내부 배포용 APK와 스토어용 AAB, iOS 내부 배포 및 App Store용 빌드를 생성합니다.

```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --profile preview --platform all
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform all
```

스토어 배포 전 Apple Developer 및 Google Play Console 계정, 앱 서명/스토어 자격 증명, 앱 아이콘·스플래시 이미지, 개인정보처리방침이 필요합니다. `app.json`의 iOS Bundle ID와 Android package 이름은 스토어 등록 후에는 변경이 어려우므로 실제 조직의 고유 식별자로 확정해야 합니다. EAS 프로젝트 연결은 `eas build:configure`를 실행할 때 진행합니다.

## Google 로그인 설정

앱은 네이티브 Google 로그인으로 받은 ID 토큰을 d94-query `POST /v1/auth/oauth/google` 로 보낸다. 가입·계정 연결 분기는 웹 소셜 로그인과 같다. 클라이언트 ID 는 비밀값이 아니다.

1. d94-web 과 같은 Google Cloud 프로젝트에 iOS 클라이언트(Bundle ID `com.tshinc.d94appmobile`)와 Android 클라이언트(패키지 `com.tshinc.d94appmobile` + 서명 키 SHA-1, `npx eas-cli credentials` 에서 확인. Play 배포 시 앱 서명 키 SHA-1 도)를 만든다.
   - 등록된 Android 클라이언트 `d94_mobile`: EAS 키 SHA-1 `AC:EC:4F:57:48:F7:9C:DA:47:EF:44:DB:79:8B:9C:53:79:4F:B5:03` (공개 지문, 비밀값 아님). 로컬 debug 빌드용은 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` (`android/app/debug.keystore`, Expo 템플릿 공용 debug 키). 키가 바뀌거나 Play 앱 서명 키를 쓰면 클라이언트를 하나 더 만든다.
2. `src/features/auth/session.ts` 의 `GOOGLE_WEB_CLIENT_ID`(= d94-web `AUTH_GOOGLE_ID`)와 `GOOGLE_IOS_CLIENT_ID` 를 채운다. 비어 있으면 버튼이 숨겨진다.
3. `app.json` `plugins` 에 `["@react-native-google-signin/google-signin", { "iosUrlScheme": "com.googleusercontent.apps.<iOS 클라이언트 ID 앞부분>" }]` 를 추가한다(값 없이 넣으면 빌드가 실패한다).
4. d94-query 서버 `.env` 에 `OAUTH_GOOGLE_CLIENT_IDS=<Web 클라이언트 ID>` 를 넣고 재배포한다.
5. 네이티브 모듈이 추가됐으므로 개발용 앱을 다시 빌드한다.

## 현재 범위

이메일 로그인·회원가입, Google 로그인(설정 후 활성), 가로 모드, 각 기능 화면(Docs·Life Metric·PDF 학습·Ayaan·인프라·CIRA)을 제공합니다. 스토어 자격 증명은 아직 설정하지 않았습니다.
