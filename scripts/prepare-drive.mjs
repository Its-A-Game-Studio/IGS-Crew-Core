import { readFileSync, writeFileSync } from 'node:fs';
const { projectId, firestoreDatabaseId } = JSON.parse(readFileSync('firebase-applet-config.json','utf8'));
const shared = readFileSync('src/lib/glb.js','utf8').replace(/^export /gm,'');
writeFileSync('drive/Studio.gs', [
  'const firebase = ' + JSON.stringify({projectId, firestoreDatabaseId}) + ';',
  shared, readFileSync('drive/Folders.gs','utf8'), readFileSync('drive/Code.gs','utf8')
].join('\n'));
