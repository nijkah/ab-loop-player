import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../app/src/main/assets/index.html', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const desktopStyles = '<link rel="stylesheet" href="desktop.css" media="(min-width: 960px) and (min-height: 540px) and (hover: hover) and (pointer: fine)">';
const html = await readFile(source, 'utf8');

await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL('index.html', output), html.replace('</head>', desktopStyles + '\n</head>')),
  copyFile(new URL('desktop.css', import.meta.url), new URL('desktop.css', output)),
]);
