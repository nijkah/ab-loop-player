#!/usr/bin/env bash
set -euo pipefail

# Run with Emscripten 6.0.13 activated and CMake/Ninja on PATH.
web="$(cd "$(dirname "$0")" && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
source_dir="$scratch/audio.cpp"
build_dir="$scratch/build"
revision=2d58fb251e4eb396f2b07f25c60d2fde16cd633c

git init -q "$source_dir"
git -C "$source_dir" fetch --depth 1 https://github.com/0xShug0/audio.cpp.git "$revision"
git -C "$source_dir" checkout --detach FETCH_HEAD
git -C "$source_dir" apply "$web/audiocpp-webgpu.patch"

emcmake cmake -S "$source_dir" -B "$build_dir" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release -DAUDIOCPP_MODEL_SET=custom -DAUDIOCPP_MODELS=bs_roformer \
  -DAUDIOCPP_DEPLOYMENT_BUILD=ON -DENGINE_ENABLE_WEBGPU=ON -DGGML_WEBGPU_JSPI=ON \
  -DENGINE_ENABLE_CUDA=OFF -DENGINE_ENABLE_HIP=OFF -DENGINE_ENABLE_VULKAN=OFF \
  -DENGINE_ENABLE_METAL=OFF -DENGINE_ENABLE_OPENMP=OFF -DGGML_OPENMP=OFF \
  -DENGINE_ENABLE_NATIVE_CPU=OFF -DENGINE_ENABLE_LLAMAFILE=OFF \
  -DAUDIOCPP_BUILD_NATIVE_MODEL_MANAGER=OFF -DAUDIOCPP_BUILD_SERVER_FRONTENDS=OFF \
  -DAUDIOCPP_BUILD_C_API=OFF -DENGINE_BUILD_TESTS=OFF \
  '-DCMAKE_CXX_FLAGS=-fwasm-exceptions -msimd128 -pthread' \
  '-DCMAKE_C_FLAGS=-msimd128 -pthread' \
  '-DCMAKE_EXE_LINKER_FLAGS=-pthread -sPTHREAD_POOL_SIZE=4'
cmake --build "$build_dir" --target audiocpp_cli -j 8

mkdir -p "$web/audiocpp"
cp "$build_dir/bin/audiocpp_cli.js" "$build_dir/bin/audiocpp_cli.wasm" "$web/audiocpp/"
cp "$source_dir/LICENSE" "$web/audiocpp/LICENSE-audio.cpp"
cp "$source_dir/external/ggml/LICENSE" "$web/audiocpp/LICENSE-ggml"
cp "$source_dir/external/cJSON/LICENSE" "$web/audiocpp/LICENSE-cJSON"
cp "$source_dir/external/libyaml/License" "$web/audiocpp/LICENSE-libyaml"
cp "$source_dir/external/lz4/LICENSE" "$web/audiocpp/LICENSE-lz4"
cp "$source_dir/external/sentencepiece/LICENSE" "$web/audiocpp/LICENSE-sentencepiece"
cp "$source_dir/external/sentencepiece/third_party/absl/LICENSE" "$web/audiocpp/LICENSE-absl"
cp "$source_dir/external/sentencepiece/third_party/protobuf-lite/LICENSE" "$web/audiocpp/LICENSE-protobuf-lite"
cp "$EMSDK/upstream/emscripten/LICENSE" "$web/audiocpp/LICENSE-emscripten"
cp "$EMSDK/upstream/emscripten/cache/ports/emdawnwebgpu/emdawnwebgpu_pkg/webgpu_cpp/LICENSE" "$web/audiocpp/LICENSE-emdawnwebgpu"
