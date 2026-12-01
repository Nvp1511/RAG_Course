const { mkdir, mkdtemp, cp, writeFile, readdir } = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const { packager } = await import('@electron/packager');
  await mkdir(path.join(root, 'work'), { recursive: true });
  const stage = await mkdtemp(path.join(root, 'work', 'desktop-package-'));
  await cp(path.join(root, 'dist'), path.join(stage, 'dist'), { recursive: true });
  await cp(path.join(root, 'electron'), path.join(stage, 'electron'), { recursive: true });
  const pkg = require('../package.json');
  await writeFile(path.join(stage, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version, main: pkg.main, author: 'RAG Course', description: pkg.description }));
  const cache = path.join(root, 'work', 'electron-cache');
  await mkdir(cache, { recursive: true });
  const entries = await readdir(cache, { recursive: true });
  const zip = entries.find(file => path.basename(file) === `electron-v${require('electron/package.json').version}-win32-x64.zip`);
  const apps = await packager({
    dir: stage, out: path.join(root, 'outputs', 'windows-app'),
    name: `RAG Course-${pkg.version}`, platform: 'win32', arch: 'x64',
    electronVersion: require('electron/package.json').version,
    electronZipDir: zip ? path.dirname(path.join(cache, zip)) : undefined,
    download: { cacheRoot: cache },
    asar: true, prune: false, overwrite: true,
    icon: path.join(root, 'electron', 'icon.ico'),
    executableName: 'RAG Course', appCopyright: 'RAG Course 2026',
    win32metadata: { CompanyName: 'RAG Course', FileDescription: 'RAG Course — Ứng dụng học tập', ProductName: 'RAG Course' },
  });
  console.log(apps.join('\n'));
})().catch(error => { console.error(error); process.exitCode = 1; });
