// Runs the API (tsx watch) and the web app (Vite) together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const run = (name, args, color) => {
  const child = spawn('npx', args, { stdio: ['inherit', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = (stream, out) => stream.on('data', (d) => out.write(d.toString().replace(/^(?=.)/gm, tag)));
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (code) console.error(`${tag}exited with code ${code}`);
    shutdown();
  });
  return child;
};

const children = [
  run('api', ['tsx', 'watch', '--clear-screen=false', 'server/index.ts'], 36),
  run('web', ['vite', '--open'], 35),
];
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill('SIGINT'));
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
