# 구간반복 플레이어 (안드로이드 앱)

동영상·음원 구간반복 + 배속 + 재생목록 플레이어.

## 웹 플레이어

웹과 Android 앱은 `app/src/main/assets/index.html`을 함께 사용합니다.
브라우저에서 이 파일을 열고 **동영상·음원 열기**를 누르면 기기의 파일을 선택할 수 있습니다.
재생 위치에서 **시작**과 **끝**을 지정하면 해당 구간을 반복합니다.
PC에서는 영상과 타임라인을 왼쪽에, 재생 컨트롤과 재생목록을 오른쪽에 표시합니다.
**분리**를 누르면 드럼, 베이스, 나머지 소리를 각각 켜고 끌 수 있습니다. 처음 사용할 때 AI 모델(약 172MB)을 내려받고 음원은 브라우저에서 직접 처리합니다.
로컬에서 확인하려면 저장소 루트에서 `npm ci --ignore-scripts --prefix web`로 의존성을 설치한 뒤 `node web/build.mjs`를 실행하고, `dist`를 로컬 HTTP 서버로 여세요.

Vercel에서 저장소를 가져올 때 **Root Directory**는 저장소 루트로 지정하세요.
`vercel.json`이 공용 화면과 PC용 스타일을 정적 배포 폴더에 생성합니다.

## APK 받기
이 저장소의 **Releases** 에서 `ABLoopPlayer.apk` 를 내려받아 설치하세요.
최신 버전 고정 링크: `https://github.com/<계정이름>/<저장소이름>/releases/latest/download/ABLoopPlayer.apk`

## APK 만드는 법 (컴퓨터에 아무것도 설치할 필요 없음)
1. GitHub에서 새 저장소(Public)를 만든다.
2. 이 폴더의 파일을 전부 업로드한다 (`.github` 폴더 포함).
3. 업로드하면 **Actions** 탭에서 자동으로 빌드가 돌고(약 3~5분), 끝나면 **Releases** 에 APK가 올라온다.

## 화면을 고치고 싶을 때
`app/src/main/assets/index.html` 만 바꿔서 다시 올리면 새 APK가 자동으로 만들어진다.
