import { fft, ifft } from './demucs/fft.js';

export const modelUrl = new URL('./models/scnet-roformer-v1.onnx', import.meta.url).href;
export const segmentSamples = 352800;
export const overlap = 0.5;

const fftSize = 4096;
const binCount = fftSize / 2;
const hop = 1024;
const firstFrame = hop - fftSize;
const unalignedFrames = Math.ceil(segmentSamples / hop) + fftSize / hop - 1;
const frameCount = unalignedFrames + unalignedFrames % 2;
const planeSize = binCount * frameCount;
const window = Float32Array.from({ length: fftSize }, (_, i) =>
  0.5 * (1 - Math.cos(2 * Math.PI * (i + 1) / (fftSize + 1))),
);
const envelope = new Float32Array(segmentSamples);

for (let frame = 0; frame < frameCount; frame++) {
  const offset = firstFrame + frame * hop;
  for (let i = Math.max(0, -offset); i < Math.min(fftSize, segmentSamples - offset); i++) {
    envelope[offset + i] += window[i] * window[i];
  }
}

function spectrum(left, right) {
  const input = new Float32Array(4 * planeSize);
  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  const frame = new Float32Array(fftSize);
  for (const [channel, samples] of [left, right].entries()) {
    const channelOffset = channel * 2 * planeSize;
    for (let t = 0; t < frameCount; t++) {
      const offset = firstFrame + t * hop;
      for (let i = 0; i < fftSize; i++) frame[i] = (samples[offset + i] ?? 0) * window[i];
      fft(real, imag, frame, fftSize);
      for (let k = 0; k < binCount; k++) {
        const index = channelOffset + k * frameCount + t;
        input[index] = real[k];
        input[index + planeSize] = imag[k];
      }
    }
  }
  return input;
}

function invert(input, masks, stem, channel, length) {
  const result = new Float32Array(length);
  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  const signal = new Float32Array(fftSize);
  const unusedImag = new Float32Array(fftSize);
  const inputOffset = channel * 2 * planeSize;
  const maskOffset = stem * 4 * planeSize;

  for (let t = 0; t < frameCount; t++) {
    const offset = firstFrame + t * hop;
    if (offset >= length) break;
    for (let k = 0; k < binCount; k++) {
      const index = inputOffset + k * frameCount + t;
      const re = input[index];
      const im = input[index + planeSize];
      const maskRe = masks[maskOffset + index];
      const maskIm = masks[maskOffset + index + planeSize];
      real[k] = re * maskRe - im * maskIm;
      imag[k] = re * maskIm + im * maskRe;
      if (k > 0) {
        real[fftSize - k] = real[k];
        imag[fftSize - k] = -imag[k];
      }
    }
    ifft(signal, unusedImag, real, imag, fftSize);
    for (let i = Math.max(0, -offset); i < Math.min(fftSize, length - offset); i++) {
      result[offset + i] += signal[i] * window[i];
    }
  }
  for (let i = 0; i < length; i++) result[i] /= envelope[i];
  return result;
}

export async function separateChunk(ort, session, left, right, length) {
  const input = spectrum(left, right);
  const tensor = new ort.Tensor('float32', input, [1, 4, binCount, frameCount]);
  const { masks } = await session.run({ spectrum: tensor });
  try {
    return [0, 1].map((stem) => [0, 1].map((channel) =>
      invert(input, masks.data, stem, channel, length),
    ));
  } finally {
    masks.dispose();
  }
}
