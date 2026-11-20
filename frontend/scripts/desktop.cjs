const { spawn } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
let vite;
let desktop;
function stop() { if (vite && !vite.killed) vite.kill(); }
process.on('exit', stop);
process.on('SIGINT', () => { desktop?.kill(); stop(); process.exit(); });

(async () => {
  let alreadyRunning = false;
  try {
    const res = await fetch('http://127.0.0.1:5173');
    if (res.ok) alreadyRunning = true;
  } catch {}

  if (!alreadyRunning) {
    vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'], { cwd: root, stdio: 'inherit', windowsHide: true });
    vite.on('error', error => { console.error(error.message); process.exitCode = 1; });
    vite.on('exit', code => { if (code && !desktop) process.exit(code); });
    for (let attempt = 0; attempt < 80; attempt++) {
      try { const result = await fetch('http://127.0.0.1:5173'); if (result.ok) break; } catch { /* Vite is starting. */ }
      if (attempt === 79) throw new Error('Không khởi động được giao diện ở cổng 5173.');
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  const env = { ...process.env, RAG_COURSE_DEV: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  desktop = spawn(require('electron'), [root], { env, cwd: root, stdio: 'inherit' });
  desktop.on('error', error => { console.error(error.message); stop(); process.exitCode = 1; });
  desktop.on('exit', code => { stop(); process.exitCode = code || 0; });
})().catch(error => { console.error(error.message); stop(); process.exitCode = 1; });
