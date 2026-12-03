import type { FlagSpec } from '../args.js';
import { booleanFlag } from '../args.js';
import type { StoredCredential } from '../credentials.js';
import type { CommandContext } from '../deps.js';
import { formatKeyValues, toJson } from '../output.js';
import { parseAndSelect } from './select.js';
import type { CliOpMap } from '../vendor/cli-contract/index.js';

const HINT = 'goals auth status --help';
const FLAGS: FlagSpec = {
  as: { type: 'string' },
  json: { type: 'boolean' },
};

type WhoAmI = CliOpMap['auth.whoami']['result'];

/** Everything `auth status` reports; the text and JSON outputs are two views of this. */
interface StatusFacts {
  name: string;
  /** The account email, or null for an anonymous account. */
  email: string | null;
  userId: string;
  label: string;
  environment: string | null;
  convexHost: string;
  createdAt: string;
  expiresAt: string;
}

/** The stored origins are validated at login, so URL parsing cannot fail here. */
function hostOf(convexUrl: string): string {
  return new URL(convexUrl).host;
}

function statusFacts(credential: StoredCredential, whoami: WhoAmI): StatusFacts {
  return {
    name: whoami.name,
    email: whoami.email ?? null,
    userId: whoami.userId,
    label: credential.label,
    environment: credential.environment ?? null,
    convexHost: hostOf(credential.convexUrl),
    createdAt: new Date(whoami.createdAt).toISOString(),
    expiresAt: new Date(whoami.expiresAt).toISOString(),
  };
}

function statusJson(facts: StatusFacts): Record<string, unknown> {
  return {
    name: facts.name,
    email: facts.email,
    anonymous: facts.email === null,
    userId: facts.userId,
    label: facts.label,
    environment: facts.environment,
    convexHost: facts.convexHost,
    createdAt: facts.createdAt,
    expiresAt: facts.expiresAt,
    valid: true,
  };
}

function statusRows(facts: StatusFacts): [string, string][] {
  return [
    ['Name', facts.name],
    ['Account', facts.email ?? 'anonymous (no email)'],
    ['User ID', facts.userId],
    ['Identity', facts.label],
    ['Environment', facts.environment ?? 'default'],
    ['Server', facts.convexHost],
    ['Created', facts.createdAt],
    ['Expires', facts.expiresAt],
    ['Valid', 'yes'],
  ];
}

export async function runStatus(args: readonly string[], ctx: CommandContext): Promise<void> {
  const { parsed, credential } = await parseAndSelect(args, FLAGS, HINT, ctx);
  const whoami = await ctx.api.call(credential, 'auth.whoami', {});
  const facts = statusFacts(credential, whoami);
  ctx.deps.stdout.write(
    booleanFlag(parsed, 'json') ? toJson(statusJson(facts)) : formatKeyValues(statusRows(facts))
  );
}
