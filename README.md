# 구간반복 플레이어 (안드로이드 앱)

동영상·음원 구간반복 + 배속 + 재생목록 플레이어.

## 웹 플레이어

웹과 Android 앱은 `app/src/main/assets/index.html`을 함께 사용합니다.
브라우저에서 이 파일을 열고 **동영상·음원 열기**를 누르면 기기의 파일을 선택할 수 있습니다.
재생 위치에서 **시작**과 **끝**을 지정하면 해당 구간을 반복합니다.
PC에서는 영상과 타임라인을 왼쪽에, 재생 컨트롤과 재생목록을 오른쪽에 표시합니다.
**분리**를 누르면 모델을 선택하고 드럼, 베이스, 나머지 소리를 각각 켜고 끌 수 있습니다. 웹에서는 선택한 모델을 처음 사용할 때 내려받고 음원은 브라우저에서 직접 처리합니다. 같은 곡의 분리 결과는 모델별로 저장됩니다.

- **SCNet-RoFormer**는 약 36MB이며 WebGPU와 WebAssembly에서 실행됩니다.
- **BS-RoFormer SW Q8**은 약 188MB의 [Q8_0 GGUF](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/680397a54fcb7164b8bbcbb6c124b15f225f0806/BS-RoFormer-SW-GGUF)를 원본 저장소에서 직접 내려받습니다. WebGPU의 `shader-f16`과 `subgroups`, WebAssembly JSPI를 지원하는 브라우저와 GPU가 필요합니다. 여섯 출력 중 드럼·베이스는 플레이어에서 각각 조절하고, 나머지 소리는 기존 믹서에 합칩니다.

로컬에서 확인하려면 저장소 루트에서 `npm ci --ignore-scripts --prefix web`로 의존성을 설치한 뒤 `node web/build.mjs`를 실행하고, `dist`를 로컬 HTTP 서버로 여세요.

Vercel에서 저장소를 가져올 때 **Root Directory**는 저장소 루트로 지정하세요.
`vercel.json`이 공용 화면과 PC용 스타일을 정적 배포 폴더에 생성합니다.

SCNet-RoFormer는 [ZFTurbo SCNet-RoFormer v1.0.24](https://github.com/ZFTurbo/Music-Source-Separation-Training/releases/tag/v1.0.24)의 MUSDB18HQ+MoisesDB 가중치를 사용합니다. `web/export-scnet-roformer.py`가 드럼·베이스 출력만 ONNX로 내보내며, 나머지 소리는 브라우저에서 원곡에 두 출력을 빼서 만듭니다. 가중치 이용 조건은 `web/models/LICENSE`에 있습니다.

같은 모델을 다시 내보내려면 저장소 루트에서 다음 명령을 실행하세요.

```sh
uv run --no-project --python 3.11 \
  --with torch==2.8.0 --with onnx==1.19.1 --with onnxruntime==1.23.2 \
  --with einops==0.8.1 --with PyYAML==6.0.2 web/export-scnet-roformer.py
```

BS-RoFormer의 브라우저 실행기는 [audio.cpp](https://github.com/0xShug0/audio.cpp)에서 빌드합니다. 브라우저에서는 메모리 사용량과 GPU 작업 수를 줄이기 위해 약 5.6초의 겹치는 분석 구간을 사용합니다. 실행기를 다시 만들려면 Emscripten 6.0.13을 활성화하고 CMake와 Ninja가 있는 환경에서 `bash web/build-audiocpp.sh`를 실행하세요.

## APK 받기
이 저장소의 **Releases** 에서 `ABLoopPlayer.apk` 를 내려받아 설치하세요.
최신 버전 고정 링크: `https://github.com/<계정이름>/<저장소이름>/releases/latest/download/ABLoopPlayer.apk`

## APK 만드는 법 (컴퓨터에 아무것도 설치할 필요 없음)
1. GitHub에서 새 저장소(Public)를 만든다.
2. 이 폴더의 파일을 전부 업로드한다 (`.github` 폴더 포함).
3. 업로드하면 **Actions** 탭에서 자동으로 빌드가 돌고(약 3~5분), 끝나면 **Releases** 에 APK가 올라온다.

## 화면을 고치고 싶을 때
`app/src/main/assets/index.html` 만 바꿔서 다시 올리면 새 APK가 자동으로 만들어진다.
