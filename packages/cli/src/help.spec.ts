import { existsSync, readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { FakeBackend } from './__testing__/fakeBackend.js';
import { createFakeBackend } from './__testing__/fakeBackend.js';
import type { Harness } from './__testing__/harness.js';
import { createHarness } from './__testing__/harness.js';
import { ISO_BOUNDARY_COMMAND } from './__testing__/periodExamples.js';

function golden(name: string): string {
  return readFileSync(new URL(`./__views__/${name}.txt`, import.meta.url), 'utf8');
}

const HELP_PAGES: [string, string[]][] = [
  ['root-help', ['--help']],
  ['auth-help', ['auth', '--help']],
  ['auth-login-help', ['auth', 'login', '--help']],
  ['auth-logout-help', ['auth', 'logout', '--help']],
  ['auth-status-help', ['auth', 'status', '--help']],
  ['auth-list-help', ['auth', 'list', '--help']],
  ['auth-use-help', ['auth', 'use', '--help']],
  ['goal-help', ['goal', '--help']],
  ['goal-list-help', ['goal', 'list', '--help']],
  ['goal-get-help', ['goal', 'get', '--help']],
  ['goal-create-help', ['goal', 'create', '--help']],
  ['goal-rename-help', ['goal', 'rename', '--help']],
  ['goal-complete-help', ['goal', 'complete', '--help']],
  ['goal-reopen-help', ['goal', 'reopen', '--help']],
  ['goal-delete-help', ['goal', 'delete', '--help']],
  ['initiative-help', ['initiative', '--help']],
  ['initiative-list-help', ['initiative', 'list', '--help']],
  ['initiative-get-help', ['initiative', 'get', '--help']],
  ['export-help', ['export', '--help']],
  ['export-markdown-help', ['export', 'markdown', '--help']],
  ['skill-help', ['skill', '--help']],
  ['skill-activate-help', ['skill', 'activate', '--help']],
];

describe('help output', () => {
  let backend: FakeBackend;
  let harness: Harness;

  beforeEach(() => {
    backend = createFakeBackend({ now: () => harness.clock.now });
    harness = createHarness(backend);
  });

  afterEach(() => {
    harness.cleanup();
  });

  it.each(HELP_PAGES)(
    'renders the %s golden, off the network and off the disk',
    async (name, argv) => {
      const result = await harness.run(argv);

      expect(result.code).toBe(0);
      expect(result.stdout).toBe(golden(name));
      expect(result.stderr).toBe('');
      expect(backend.requests).toEqual([]);
      expect(existsSync(harness.credentialsPath)).toBe(false);
    }
  );

  it('pins the ISO boundary example in the goal list golden', () => {
    expect(golden('goal-list-help')).toContain(ISO_BOUNDARY_COMMAND);
  });

  it('accepts -h for the root page', async () => {
    const result = await harness.run(['-h']);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(golden('root-help'));
  });

  it('accepts -h after a family', async () => {
    const result = await harness.run(['auth', '-h']);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(golden('auth-help'));
  });

  it('resolves help before validating the other flags', async () => {
    const result = await harness.run([
      'auth',
      'login',
      '--webapp-url',
      'https://x.example',
      '--help',
    ]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(golden('auth-login-help'));
    expect(backend.requests).toEqual([]);
  });

  it('reports an unknown command', async () => {
    const result = await harness.run(['foo', '--help']);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr.startsWith('Usage: ')).toBe(true);
    expect(result.stderr).toContain("unknown command 'foo'");
    expect(result.stderr).toContain('goals --help');
  });

  it('reports an unknown action', async () => {
    const result = await harness.run(['auth', 'nope', '--help']);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr.startsWith('Usage: ')).toBe(true);
    expect(result.stderr).toContain("unknown action 'nope' for 'goals auth'");
    expect(result.stderr).toContain('goals auth --help');
  });
});
