import { readFile, writeFile, copyFile } from 'node:fs/promises';
const dist = new URL('../dist/', import.meta.url);
const entry = 'src/games/fat-fighter/index.html';
const file = name => new URL(name, dist);
const landing = await readFile(file('index.html'), 'utf8');
if (!landing.includes(entry)) throw Error('Missing GIE demo game link');
await copyFile(file('index.html'), file('gie.html'));
const game = await readFile(file(entry), 'utf8');
const demoLink = /href="(?:\.\.\/\.\.\/\.\.\/index\.html|\/feizhai-fight\/index\.html)"/;
if (!demoLink.test(game)) throw Error('Missing game link to GIE demo');
await writeFile(file(entry), game.replace(demoLink, 'href="../../../gie.html"'));
await writeFile(file('index.html'), `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>肥宅格斗</title><meta http-equiv="refresh" content="0; url=./${entry}"></head>
<body><a href="./${entry}">进入《肥宅格斗》</a></body></html>\n`);
