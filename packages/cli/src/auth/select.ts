import type { FlagSpec, ParsedArgs } from '../args.js';
import { parseFlags, stringFlag } from '../args.js';
import type { CredentialsFile, StoredCredential } from '../credentials.js';
import { readCredentials, selectCredential } from '../credentials.js';
import type { CommandContext } from '../deps.js';
import type { CliOpMap, CliOpName } from '../vendor/cli-contract/index.js';

export interface SelectedIdentity {
  credential: StoredCredential;
  file: CredentialsFile;
}

/**
 * Reads the store and selects the target identity with the one selection order every command
 * shares (`--as`, GOALS_AS, the default, then the only account).
 *
 * Call this only after every flag has been parsed and validated, so usage errors never touch
 * the credentials file.
 */
export async function selectIdentity(
  parsed: ParsedArgs,
  ctx: CommandContext
): Promise<SelectedIdentity> {
  const { credentials } = await readCredentials(ctx.deps.storeOptions);
  const credential = selectCredential(credentials, {
    as: stringFlag(parsed, 'as'),
    env: ctx.deps.env,
  });
  return { credential, file: credentials };
}

/** Parses a command's flags, then selects the identity; the shape every auth command uses. */
export async function parseAndSelect(
  args: readonly string[],
  flags: FlagSpec,
  hint: string,
  ctx: CommandContext
): Promise<{ parsed: ParsedArgs } & SelectedIdentity> {
  const parsed = parseFlags(args, flags, hint);
  return { parsed, ...(await selectIdentity(parsed, ctx)) };
}

/**
 * Selects the identity, runs one gateway op with it, and also returns the identity's label so a
 * command can name the account it read from without a second store read.
 *
 * Callers validate the flags they own before calling this. Selection then reads the credential
 * store and can still throw for an unknown `--as` identity (`selectCredential` in `credentials.ts`),
 * which is reported before any request is sent.
 */
export async function callAsIdentityWithLabel<K extends CliOpName>(
  ctx: CommandContext,
  parsed: ParsedArgs,
  op: K,
  args: CliOpMap[K]['args']
): Promise<{ result: CliOpMap[K]['result']; label: string }> {
  const { credential } = await selectIdentity(parsed, ctx);
  return { result: await ctx.api.call(credential, op, args), label: credential.label };
}

/**
 * Selects the identity and runs one gateway op with it. Callers validate the flags they own before
 * calling this, so a usage error from those flags never reads the store or sends a request. An
 * unknown `--as` identity is still reported here, after that validation and before any request.
 */
export async function callAsIdentity<K extends CliOpName>(
  ctx: CommandContext,
  parsed: ParsedArgs,
  op: K,
  args: CliOpMap[K]['args']
): Promise<CliOpMap[K]['result']> {
  return (await callAsIdentityWithLabel(ctx, parsed, op, args)).result;
}
