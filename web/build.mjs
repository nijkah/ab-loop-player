import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../app/src/main/assets/index.html', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const desktopStyles = '<link rel="stylesheet" href="desktop.css" media="(min-width: 960px) and (min-height: 540px) and (hover: hover) and (pointer: fine)">';
const html = await readFile(source, 'utf8');
const ort = new URL('node_modules/onnxruntime-web/dist/', import.meta.url);
const demucs = new URL('node_modules/demucs-web/src/', import.meta.url);
const ortOutput = new URL('ort/', output);
const demucsOutput = new URL('demucs/', output);
const modelOutput = new URL('models/', output);
const ortFiles = [
  'ort.webgpu.min.mjs',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
];

await Promise.all([ortOutput, demucsOutput, modelOutput].map((dir) => mkdir(dir, { recursive: true })));
await Promise.all([
  writeFile(new URL('index.html', output), html.replace('</head>', desktopStyles + '\n</head>')),
  copyFile(new URL('desktop.css', import.meta.url), new URL('desktop.css', output)),
  copyFile(new URL('bs-roformer-q8.mjs', import.meta.url), new URL('bs-roformer-q8.mjs', output)),
  copyFile(new URL('bs-roformer-worker.js', import.meta.url), new URL('bs-roformer-worker.js', output)),
  cp(new URL('audiocpp/', import.meta.url), new URL('audiocpp/', output), { recursive: true }),
  copyFile(new URL('scnet-roformer.mjs', import.meta.url), new URL('scnet-roformer.mjs', output)),
  copyFile(new URL('models/scnet-roformer-v1.onnx', import.meta.url), new URL('scnet-roformer-v1.onnx', modelOutput)),
  copyFile(new URL('models/LICENSE', import.meta.url), new URL('LICENSE', modelOutput)),
  ...ortFiles.map((file) => copyFile(new URL(file, ort), new URL(file, ortOutput))),
  copyFile(new URL('fft.js', demucs), new URL('fft.js', demucsOutput)),
  copyFile(new URL('../LICENSE', demucs), new URL('LICENSE', demucsOutput)),
]);
