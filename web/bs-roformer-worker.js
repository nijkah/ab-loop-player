/* global createAudioCpp */
importScripts('./audiocpp/audiocpp_cli.js');

async function copyIntoWasm(fs, path, blob) {
  const stream = fs.open(path, 'w');
  try {
    fs.truncate(path, blob.size);
    const blockSize = 8 * 1024 * 1024;
    for (let offset = 0; offset < blob.size; offset += blockSize) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + blockSize).arrayBuffer());
      fs.write(stream, bytes, 0, bytes.length, offset);
    }
  } finally {
    fs.close(stream);
  }
}

const logs = [];
function log(line) {
  logs.push(line);
  if (logs.length > 12) logs.shift();
  if (self.location.hostname === '127.0.0.1') self.postMessage({ trace: line });
}
self.onmessage = async ({ data }) => {
  try {
    const runtimeURL = new URL('./audiocpp/audiocpp_cli.js', self.location.href);
    const runtime = await createAudioCpp({
      mainScriptUrlOrBlob: runtimeURL.href,
      locateFile: (file) => new URL(file, runtimeURL).href,
      print: log,
      printErr: log,
    });
    const fs = runtime.FS;
    await copyIntoWasm(fs, '/model.gguf', data.weights);
    await copyIntoWasm(fs, '/input.wav', data.audio);
    fs.mkdir('/stems');
    const status = await runtime.callMain([
      '--task', 'sep', '--family', 'bs_roformer', '--model', '/model.gguf',
      '--backend', 'webgpu', '--threads', '2', '--audio', '/input.wav',
      '--out-dir', '/stems', '--out-format', 'float32', '--log',
    ]);
    if (status !== 0) throw new Error('BS-RoFormer 실행 오류 (' + status + ')');
    const stems = ['drums', 'bass'].map((name) => fs.readFile('/stems/' + name + '.wav').buffer);
    self.postMessage({ stems }, stems);
  } catch (error) {
    const message = logs.some((line) => line.includes('timed out'))
      ? 'WebGPU 응답 시간이 초과됐어요. SCNet-RoFormer로 분리해 보세요'
      : error instanceof WebAssembly.RuntimeError
        ? 'WebGPU 분리 중 오류가 발생했어요'
        : error.message || String(error);
    self.postMessage({ error: message, details: [...logs, error.stack].join('\n') });
  }
};
