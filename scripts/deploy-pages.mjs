// Publish the built site (dist/) to the gh-pages branch, which GitHub Pages serves.
// Usage: npm run deploy   (builds first, then pushes dist/ as a single commit).
import { execSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });
const read = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

const remote = read('git remote get-url origin');
const dist = 'dist';
if (!existsSync(join(dist, 'index.html'))) throw new Error('Falta dist/index.html: ejecuta antes "npm run build".');

// No Jekyll processing (it would hide files starting with "_").
writeFileSync(join(dist, '.nojekyll'), '');
rmSync(join(dist, '.git'), { recursive: true, force: true });

const name = read('git config user.name');
const email = read('git config user.email');
run('git init -q -b gh-pages', dist);
run(`git -c user.name="${name}" -c user.email="${email}" add -A`, dist);
run(`git -c user.name="${name}" -c user.email="${email}" commit -q -m "Publicar sitio"`, dist);
run(`git push -f "${remote}" gh-pages`, dist);
rmSync(join(dist, '.git'), { recursive: true, force: true });
console.log('Publicado en la rama gh-pages.');
