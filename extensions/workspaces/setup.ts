import type { JsonObject } from '@earendil-works/pi-durable'
import type { Context } from '@earendil-works/chord/context'
import { tmpdir } from 'node:os'
import {
  checkPids,
  checkTemp,
  defaultCheckLimitsSeconds,
  limitsFor,
  parseCheck,
  runLanderCheck,
} from './checks.ts'

export async function setup(
  home: string,
  source: string,
  path: string,
  settings: JsonObject,
  context: Context,
) {
  const entries =
    (settings as { isolates?: { worktree?: { setup?: unknown } } }).isolates?.worktree?.setup ?? []
  const commands = Array.isArray(entries) ? entries.map(parseCheck) : undefined
  if (!commands?.every((command) => command !== undefined))
    throw new Error(
      'isolates.worktree.setup must be an array of commands or { "command", "timeout" } with timeout in seconds',
    )
  for (const check of commands) {
    context.abortSignal?.throwIfAborted()
    const ran = await runLanderCheck(
      path,
      check.command,
      context,
      checkPids(home),
      checkTemp(home),
      limitsFor(check, defaultCheckLimitsSeconds),
      undefined,
      { ULTIMATE_SOURCE: source, TMPDIR: process.env.TMPDIR ?? tmpdir() },
    )
    if (ran.failure !== undefined)
      throw new Error(`Worktree setup failed: ${check.command}: ${ran.failure}`)
  }
}
