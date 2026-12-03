import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { FakeBackend } from './__testing__/fakeBackend.js';
import { createFakeBackend } from './__testing__/fakeBackend.js';
import type { Harness } from './__testing__/harness.js';
import { createHarness } from './__testing__/harness.js';
import { ISO_BOUNDARY_COMMAND, fillPeriodPlaceholders } from './__testing__/periodExamples.js';
import { extractGoalsCommands, flagValues, tokenize } from './__testing__/skillCommands.js';
import { commandHelpFamilies } from './cli.js';

const REFERENCE = readFileSync(
  new URL('../skills/goals-cli/REFERENCE.md', import.meta.url),
  'utf8'
);

const COMMANDS = extractGoalsCommands(REFERENCE);

/** Each recipe as its heading (`a: Export a whole year as markdown`) and its section body. */
const RECIPES: [string, string][] = REFERENCE.split('\n### Recipe ')
  .slice(1)
  .map((section) => [section.split('\n', 1)[0] ?? '', section]);

/** The fake backend's clock stays at the harness start instant. */
const backendClock = { now: Date.UTC(2026, 0, 1) };

const EXPORT_FILE = 'goals-2026.md';

interface World {
  backend: FakeBackend;
  harness: Harness;
}

/** A world with the `default` and `dev` identities stored and signed in. */
async function createSignedInWorld(): Promise<World> {
  const backend = createFakeBackend({ now: () => backendClock.now });
  const harness = createHarness(backend);
  const first = await harness.run(['auth', 'login']);
  const second = await harness.run(['auth', 'login', '--name', 'dev', '--env', 'dev']);
  if (first.code !== 0 || second.code !== 0) {
    harness.cleanup();
    throw new Error(`could not seed identities: ${first.stderr}${second.stderr}`);
  }
  return { backend, harness };
}

/**
 * A signed-in world whose server tokens are revoked. `goals auth use dev` is a usage error when
 * no identity exists, so every documented command needs a stored identity to stay below exit 2;
 * revoking the tokens then keeps every data command failing before it can write an export file.
 */
async function createPreparedWorld(): Promise<World> {
  const world = await createSignedInWorld();
  for (const issued of world.backend.issued) {
    if (issued.token !== '') world.backend.invalidate(issued.token);
  }
  return world;
}

/** The period flags a recipe pins: each must take one value across the recipe's commands. */
const PERIOD_FLAGS = ['year', 'quarter', 'week'] as const;
type PeriodFlag = (typeof PERIOD_FLAGS)[number];
type PeriodValues = Record<PeriodFlag, string[]>;

/** Tokenized argv (without `goals`) of every bash command in a markdown section. */
function commandsIn(markdown: string): string[][] {
  return extractGoalsCommands(markdown).map(tokenize);
}

/** Every value each period flag takes across the given tokenized commands. */
function periodValuesOf(argvs: string[][]): PeriodValues {
  return {
    year: argvs.flatMap((argv) => flagValues(argv, 'year')),
    quarter: argvs.flatMap((argv) => flagValues(argv, 'quarter')),
    week: argvs.flatMap((argv) => flagValues(argv, 'week')),
  };
}

/** One message per period flag that takes more than one distinct value; empty when they agree. */
function periodConflicts(values: PeriodValues): string[] {
  return PERIOD_FLAGS.flatMap((flag) => {
    const distinct = [...new Set(values[flag])];
    return distinct.length > 1 ? [`--${flag} takes ${distinct.join(', ')}`] : [];
  });
}

/** The body of the recipe whose heading starts with `letter:`. */
function recipe(letter: string): string {
  const found = RECIPES.find(([heading]) => heading.startsWith(`${letter}:`));
  if (found === undefined) throw new Error(`no recipe ${letter}`);
  return found[1];
}

describe('skill reference consistency', () => {
  it('extracts a command per line from the bash fences', () => {
    expect(COMMANDS.length).toBeGreaterThanOrEqual(25);
  });

  it.each(COMMANDS)('parses `%s`', async (commandLine) => {
    const { harness } = await createPreparedWorld();
    try {
      const result = await harness.run(tokenize(fillPeriodPlaceholders(commandLine)));

      expect(result.code).not.toBe(2);
      expect(result.stderr.startsWith('Usage:')).toBe(false);
      expect(existsSync(EXPORT_FILE)).toBe(false);
    } finally {
      harness.cleanup();
    }
  });

  it('pins the ISO boundary example in the reference', () => {
    expect(REFERENCE).toContain(ISO_BOUNDARY_COMMAND);
  });

  it('parses the ISO boundary example through the real parser', async () => {
    const { backend, harness } = await createSignedInWorld();
    try {
      const result = await harness.run(tokenize(ISO_BOUNDARY_COMMAND));

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('No goals found.\n');
      expect(backend.ops()).toEqual([
        { op: 'goal.list', args: { scope: 'weekly', year: 2026, quarter: 4, week: 53 } },
      ]);
    } finally {
      harness.cleanup();
    }
  });

  it.each(RECIPES)('keeps one period in recipe %s', (_heading, section) => {
    const argvs = commandsIn(section);

    expect(argvs.length, 'commands in the recipe').toBeGreaterThan(0);
    expect(periodConflicts(periodValuesOf(argvs))).toEqual([]);
  });

  it('pins one explicit --week, with the same value, on both recipe f child commands', () => {
    const children = commandsIn(recipe('f')).filter(
      (argv) => flagValues(argv, 'parent').length > 0
    );

    expect(children).toHaveLength(2);
    expect(children.map((argv) => flagValues(argv, 'week'))).toEqual([['<week>'], ['<week>']]);
  });

  it('keeps recipe d goal list and export steps on one year and quarter', () => {
    const steps = commandsIn(recipe('d')).filter(
      (argv) => (argv[0] === 'goal' && argv[1] === 'list') || argv[0] === 'export'
    );

    expect(steps.some((argv) => argv[0] === 'goal' && argv[1] === 'list')).toBe(true);
    expect(steps.some((argv) => argv[0] === 'export')).toBe(true);
    const values = periodValuesOf(steps);
    expect(periodConflicts(values)).toEqual([]);
    expect(new Set(values.year)).toEqual(new Set(['<year>']));
    expect(new Set(values.quarter)).toEqual(new Set(['<quarter>']));
    expect(values.week).toEqual([]);
  });

  it('leaves a placeholder under the wrong flag in place, so the parser check rejects it', async () => {
    const filled = fillPeriodPlaceholders(
      'goals goal list --scope weekly --year <year> --quarter <quarter> --week <quarter>'
    );
    expect(filled).toBe('goals goal list --scope weekly --year 2026 --quarter 4 --week <quarter>');

    const { harness } = await createSignedInWorld();
    try {
      const result = await harness.run(tokenize(filled));

      expect(result.code).toBe(2);
      expect(result.stderr.startsWith('Usage:')).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  it('fills each placeholder under its own flag, with a space or an equals sign', () => {
    expect(fillPeriodPlaceholders('goals x --year <year> --quarter=<quarter> --week <week>')).toBe(
      'goals x --year 2026 --quarter=4 --week 49'
    );
    expect(fillPeriodPlaceholders('goals x --week <quarter> --year <week>')).toBe(
      'goals x --week <quarter> --year <week>'
    );
  });

  it('documents every help family action', () => {
    const commands = commandHelpFamilies.flatMap((family) =>
      Object.keys(family.actions).map((action) => `goals ${family.name} ${action}`)
    );

    expect(commands.length).toBeGreaterThan(0);
    for (const command of commands) expect(REFERENCE).toContain(command);
  });

  it('lists recipes a to h in order', () => {
    const positions = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((letter) => {
      const at = REFERENCE.indexOf(`\n### Recipe ${letter}:`);
      expect(at, `Recipe ${letter}`).toBeGreaterThanOrEqual(0);
      return at;
    });

    expect(positions).toEqual([...positions].sort((left, right) => left - right));
  });

  it.each(['--yes', '--json', 'GOALS_AS', 'goal-log history', 'Not logged in'])(
    'states the %s rule',
    (text) => {
      expect(REFERENCE).toContain(text);
    }
  );

  it('fails the parser check on a bogus flag, so the check can fail', async () => {
    const [command] = extractGoalsCommands('```bash\ngoals goal list --bogus\n```');
    const { harness } = await createPreparedWorld();
    try {
      const result = await harness.run(tokenize(command));

      expect(result.code).toBe(2);
      expect(result.stderr.startsWith('Usage:')).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  it('rejects a bash fence line that is not a goals command', () => {
    expect(() => extractGoalsCommands('```bash\nnpm i -g goals-cli\n```')).toThrow(
      /not a goals command/
    );
  });
});

describe('tokenize', () => {
  it('keeps quoted arguments together', () => {
    expect(tokenize('goals goal create --title "Ship the beta"')).toEqual([
      'goal',
      'create',
      '--title',
      'Ship the beta',
    ]);
    expect(tokenize("goals goal rename <goal-id> --title 'Two words'")).toEqual([
      'goal',
      'rename',
      '<goal-id>',
      '--title',
      'Two words',
    ]);
  });

  it('throws on an unterminated quote', () => {
    expect(() => tokenize('goals goal get "abc')).toThrow(/unterminated/);
  });

  it('requires the goals prefix', () => {
    expect(() => tokenize('npm i -g goals-cli')).toThrow(/does not start with goals/);
  });
});

describe('period checks reject the inputs they exist to catch', () => {
  it('reads `--flag value` and `--flag=value` alike', () => {
    const argv = tokenize('goals goal list --week 30 --year=2026 --week=31');

    expect(flagValues(argv, 'week')).toEqual(['30', '31']);
    expect(flagValues(argv, 'year')).toEqual(['2026']);
  });

  it('reports no value for a flag with nothing after it', () => {
    expect(flagValues(tokenize('goals goal list --week'), 'week')).toEqual([]);
  });

  it('reports a period flag that two commands of one recipe give different values', () => {
    const values = periodValuesOf([
      tokenize('goals goal list --scope weekly --week 30'),
      tokenize('goals goal create --scope daily --week 31'),
    ]);

    expect(periodConflicts(values)).toEqual(['--week takes 30, 31']);
  });

  it('reports nothing when every command of a recipe agrees', () => {
    const values = periodValuesOf([
      tokenize('goals goal list --year 2026 --quarter 3 --week 30'),
      tokenize('goals goal create --year=2026 --quarter=3 --week 30'),
    ]);

    expect(periodConflicts(values)).toEqual([]);
  });

  it('finds no commands in a section without bash fences, which the recipe check turns into a failure', () => {
    expect(commandsIn('### Recipe z: Nothing to run\n\nNo commands here.\n')).toEqual([]);
  });
});
