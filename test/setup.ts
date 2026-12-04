import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { testTempPrefix } from './sweep-temp.ts'

// macOS's TMPDIR is a symlink (/var -> /private/var); git and the server report the resolved path.
const testTmpdir = realpathSync(mkdtempSync(join(tmpdir(), `${testTempPrefix}${process.pid}-`)))
const agentDir = mkdtempSync(join(testTmpdir, 'ultimate-test-pi-'))
process.env.PI_CODING_AGENT_DIR = agentDir
// Every boot would otherwise run the machine's real `claude auth status` (about 170 ms of CPU each); tests that need
// a Claude CLI stub their own.
process.env.PI_CLAUDE_CODE_COMMAND = join(testTmpdir, 'no-claude')
// Provider keys from the environment would make a configured model available, and summaries would prefer it over the
// scripted one: tests see only the logins they create.
for (const key of Object.keys(process.env))
  if (/_API_KEY$|_OAUTH_TOKEN$/.test(key)) delete process.env[key]
// Tests run without the supervisor's ULTIMATE_* variables: removed once for every file, not stubbed per test, so
// concurrent tests never see them come back. Inside a preview ULTIMATE_MODEL would otherwise override every model a test
// expects (#537493: test/default-model.test.ts, which imports no helpers, failed a preview's suite).
for (const key of Object.keys(process.env)) if (key.startsWith('ULTIMATE_')) delete process.env[key]
// Never use the machine's agy login: tests that need ACP stub its command.
process.env.ULTIMATE_AGY_COMMAND = join(testTmpdir, 'no-agy')
// Test servers, and the previews they start, must never publish on this machine's tailnet: they find no Tailscale CLI.
process.env.TAILSCALE_COMMAND = join(testTmpdir, 'no-tailscale')
// Git reads no global, XDG or system config in tests: the machine's own settings changed what tests saw. A global
// `commit.gpgsign` made every test commit need a signer ("never fails a commit when the log cannot be written" points
// TMPDIR at a missing folder, which signing needs), and a global excludes file hid a test's `output.txt` ("release
// handles failed checkouts but never removes detached unlanded work"). A test's own repository config still applies.
process.env.GIT_CONFIG_GLOBAL = '/dev/null'
process.env.GIT_CONFIG_NOSYSTEM = '1'
process.env.XDG_CONFIG_HOME = join(testTmpdir, 'xdg')
// No background `git maintenance run --auto --detach` after test commits: Git 2.54 runs it after a source
// copy's first commit and repacks, deleting loose objects a local `git clone` of it is still copying ("failed to copy
// file" in extensions/update/test/e2e/update-merge.test.ts).
const gitConfigs = Number(process.env.GIT_CONFIG_COUNT ?? 0)
process.env[`GIT_CONFIG_KEY_${gitConfigs}`] = 'maintenance.auto'
process.env[`GIT_CONFIG_VALUE_${gitConfigs}`] = 'false'
process.env.GIT_CONFIG_COUNT = String(gitConfigs + 1)
// Instance startup sweeps must never inspect the machine's real preview homes during tests.
const previousTmpdir = process.env.TMPDIR
process.env.TMPDIR = testTmpdir

afterAll(() => {
  if (previousTmpdir === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = previousTmpdir
  rmSync(testTmpdir, { recursive: true, force: true })
})
