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

## 현재 범위

초기 화면에 `David 94` 워드마크만 표시합니다. 백엔드 연결, 로그인, 앱 내 기능 및 스토어 자격 증명은 아직 설정하지 않았습니다.
