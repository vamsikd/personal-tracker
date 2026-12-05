import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

function withWindowsJavaOnPath(env) {
  if (process.platform !== 'win32') {
    return env;
  }

  const nextEnv = { ...env };
  const currentPath = nextEnv.PATH ?? nextEnv.Path ?? '';
  const candidates = [];

  if (nextEnv.JAVA_HOME) {
    candidates.push(path.join(nextEnv.JAVA_HOME, 'bin'));
  }

  const programFilesDirs = [
    process.env.ProgramFiles,
    'C:\\Program Files',
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Java',
  ].filter(Boolean);

  for (const baseDir of programFilesDirs) {
    if (!existsSync(baseDir)) {
      continue;
    }
    try {
      for (const entry of readdirSync(baseDir)) {
        if (/^(jdk|jre|microsoft-jdk|temurin)/i.test(entry)) {
          const binDir = path.join(baseDir, entry, 'bin');
          if (existsSync(path.join(binDir, 'java.exe'))) {
            candidates.push(binDir);
          }
        }
      }
    } catch {
      // Ignore unreadable system directories.
    }
  }

  if (candidates.length > 0) {
    const prefix = candidates.join(path.delimiter);
    nextEnv.PATH = currentPath ? `${prefix}${path.delimiter}${currentPath}` : prefix;
    nextEnv.Path = nextEnv.PATH;
  }

  return nextEnv;
}

const mobileDir = path.resolve(process.cwd(), 'apps', 'mobile');
const cwd = existsSync(path.join(process.cwd(), 'firestore.rules')) ? process.cwd() : mobileDir;

const env = withWindowsJavaOnPath(process.env);
const isWindows = process.platform === 'win32';
const result = spawnSync(
  isWindows ? 'cmd.exe' : 'firebase',
  isWindows
    ? [
        '/d',
        '/c',
        'firebase emulators:exec --only firestore --project personal-tracker-rules-test ..\\..\\scripts\\run-rules-jest.cmd',
      ]
    : [
        'emulators:exec',
        '--only',
        'firestore',
        '--project',
        'personal-tracker-rules-test',
        'pnpm run test:rules:jest',
      ],
  {
    cwd,
    env,
    stdio: 'inherit',
  },
);

if (result.error) {
  console.error(`ERROR: Failed to run Firestore rules tests: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
