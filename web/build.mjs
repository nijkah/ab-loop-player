import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const source = new URL('../app/src/main/assets/index.html', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const desktopStyles = '<link rel="stylesheet" href="desktop.css" media="(min-width: 960px) and (min-height: 540px) and (hover: hover) and (pointer: fine)">';
const html = await readFile(source, 'utf8');
const ort = new URL('node_modules/onnxruntime-web/dist/', import.meta.url);
const demucs = new URL('node_modules/demucs-web/src/', import.meta.url);
const ortOutput = new URL('ort/', output);
const demucsOutput = new URL('demucs/', output);
const ortFiles = [
  'ort.webgpu.min.mjs',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
];
const demucsFiles = (await readdir(demucs)).filter((file) => file.endsWith('.js'));

await Promise.all([ortOutput, demucsOutput].map((dir) => mkdir(dir, { recursive: true })));
await Promise.all([
  writeFile(new URL('index.html', output), html.replace('</head>', desktopStyles + '\n</head>')),
  copyFile(new URL('desktop.css', import.meta.url), new URL('desktop.css', output)),
  ...ortFiles.map((file) => copyFile(new URL(file, ort), new URL(file, ortOutput))),
  ...demucsFiles.map((file) => copyFile(new URL(file, demucs), new URL(file, demucsOutput))),
  copyFile(new URL('../LICENSE', demucs), new URL('LICENSE', demucsOutput)),
]);
