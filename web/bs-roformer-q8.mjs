const sampleRate = 44100;
const blockSamples = 36 * sampleRate;
const crossfade = 4 * sampleRate;

export async function checkAdapter() {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter?.features.has('shader-f16') || !adapter.features.has('subgroups')) {
    throw new Error('WebGPU shader-f16과 subgroups를 지원하는 GPU가 필요해요');
  }
}

function makeWave(left, right, start, end) {
  const length = (end - start) * 8;
  const header = new DataView(new ArrayBuffer(44));
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, 36 + length, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 3, true); // IEEE float
  header.setUint16(22, 2, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 8, true);
  header.setUint16(32, 8, true);
  header.setUint16(34, 32, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, length, true);
  const pcm = new Float32Array((end - start) * 2);
  for (let i = start, j = 0; i < end; i++) {
    pcm[j++] = left[i];
    pcm[j++] = right[i];
  }
  return new Blob([header.buffer, pcm], { type: 'audio/wav' });
}

async function separateBlock(weights, audio, signal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./bs-roformer-worker.js', import.meta.url));
  try {
    return await new Promise((resolve, reject) => {
      const abort = () => finish(reject, signal.reason);
      const finish = (complete, value) => {
        signal.removeEventListener('abort', abort);
        complete(value);
      };
      signal.addEventListener('abort', abort, { once: true });
      worker.onerror = (event) => {
        event.preventDefault();
        console.warn(event.message);
        finish(reject, new Error('WebGPU 실행기가 중단됐어요'));
      };
      worker.onmessage = ({ data }) => {
        if ('trace' in data) console.debug(data.trace);
        if (data.error) {
          console.warn(data.details);
          finish(reject, new Error(data.error));
        } else if (data.stems) {
          finish(resolve, data.stems);
        }
      };
      worker.postMessage({ weights, audio });
    });
  } finally {
    worker.terminate();
  }
}

export async function separate(left, right, weights, signal, report) {
  signal.throwIfAborted();
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  const context = new Context({ sampleRate });
  try {
    const output = [0, 1].map(() => [new Float32Array(left.length), new Float32Array(left.length)]);
    // The audio.cpp browser CLI is single-use. Recreate its worker per block to release GPU memory.
    for (let start = 0; start < left.length; start += blockSamples - crossfade) {
      const end = Math.min(start + blockSamples, left.length);
      report(start / left.length * 100, 'BS-RoFormer SW Q8 · WebGPU에서 분리 중');
      const stems = await separateBlock(weights, makeWave(left, right, start, end), signal);
      const buffers = await Promise.all(stems.map((stem) => context.decodeAudioData(stem)));
      signal.throwIfAborted();
      buffers.forEach((buffer, stem) => {
        if (buffer.length !== end - start || buffer.numberOfChannels !== 2) {
          throw new Error('분리된 오디오 길이 또는 채널 수가 맞지 않아요');
        }
        for (let channel = 0; channel < 2; channel++) {
          const samples = buffer.getChannelData(channel);
          const previous = output[stem][channel];
          const overlap = start === 0 ? 0 : Math.min(crossfade, samples.length);
          for (let i = 0; i < overlap; i++) {
            const weight = i / overlap;
            previous[start + i] = previous[start + i] * (1 - weight) + samples[i] * weight;
          }
          previous.set(samples.subarray(overlap), start + overlap);
        }
      });
      if (end === left.length) break;
    }
    return output;
  } finally {
    await context.close();
  }
}
