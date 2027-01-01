import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const environment = path.join(root, '.venv');
const python = process.platform === 'win32'
  ? path.join(environment, 'Scripts', 'python.exe')
  : path.join(environment, 'bin', 'python');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`Cannot run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.signal) {
    console.error(`${command} terminated by ${result.signal}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const args = process.argv.slice(2);
if (args[0] === '--setup') {
  if (!existsSync(environment)) run('python', ['-m', 'venv', environment]);
  if (!existsSync(python)) {
    console.error('The .venv is incomplete. Repair it before running npm run python:setup again.');
    process.exit(1);
  }
  run(python, ['--version']);
  run(python, ['-m', 'pip', 'install', '-r', path.join(root, 'requirements.txt')]);
} else {
  if (!existsSync(python)) {
    console.error('Python environment missing. Run npm run python:setup first.');
    process.exit(1);
  }
  run(python, args);
}
