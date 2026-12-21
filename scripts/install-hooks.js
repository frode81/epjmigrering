// Kjøres av `npm install` (prepare). Peker git til .githooks/ slik at testene kjører før hver commit.
// Gjør ingenting utenfor et git-repo (f.eks. Docker eller Cloudflare-bygg).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (process.env.CI || !existsSync('.git')) process.exit(0);
try {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' }); // NOSONAR: utviklerens egen git i PATH
  console.log('git hooks: .githooks/ er aktivert (npm test kjøres før hver commit)');
} catch {
  // git finnes ikke: hopp over
}
