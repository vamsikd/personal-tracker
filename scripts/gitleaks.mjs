import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const mode = process.argv[2] ?? 'detect';
const args =
  mode === 'staged'
    ? ['protect', '--staged', '--no-banner', '--redact']
    : ['detect', '--source', '.', '--no-banner', '--redact'];

function resolveGitleaksBinary() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      const wingetLink = path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'gitleaks.exe');
      if (existsSync(wingetLink)) {
        return wingetLink;
      }

      const wingetPackages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
      if (existsSync(wingetPackages)) {
        for (const entry of readdirSync(wingetPackages)) {
          if (entry.toLowerCase().startsWith('gitleaks.gitleaks')) {
            const candidate = path.join(wingetPackages, entry, 'gitleaks.exe');
            if (existsSync(candidate)) {
              return candidate;
            }
          }
        }
      }
    }
  }
  return 'gitleaks';
}

const bin = resolveGitleaksBinary();
const result = spawnSync(bin, args, { stdio: 'inherit' });

if (result.error) {
  if (result.error.code === 'ENOENT') {
    console.error(
      [
        'ERROR: gitleaks is not installed or not on PATH.',
        'Install it before running pnpm verify:',
        '  Windows: winget install Gitleaks.Gitleaks',
        '  macOS:   brew install gitleaks',
        '  Linux:   https://github.com/gitleaks/gitleaks/releases',
      ].join('\n'),
    );
  } else {
    console.error(`ERROR: Failed to execute gitleaks: ${result.error.message}`);
  }
  process.exit(1);
}

process.exit(result.status ?? 1);
