/** Projects in the browser: the Ultimate instances running on this machine, for the rail. Browser-safe. */
import { actionRef } from '../../shared/extension-api.ts'

/**
 * One running instance: its project's name, its URL, and its live state when it answered. On this machine the URL is
 * loopback; on another machine (`machine`) it is that instance's tailnet address.
 */
export type RunningProject = {
  name: string
  url: string
  /** The machine it runs on, as `remotes` in user settings names it; absent on this machine. */
  machine?: string
  /** Its machine did not answer: listed from `remotes`, without live state. */
  offline?: boolean
  /** The instance this page shows. */
  current: boolean
  /**
   * Its `origin` on GitHub, `<owner>/<repo>` as GitHub spells it, with its visibility when `gh` knew it; absent off
   * GitHub and until the first read finished.
   */
  repo?: { name: string; url: string; visibility?: 'public' | 'private' | 'internal' }
  /** Conversations running a turn now; absent when its `status` did not answer. */
  busy?: number
  /** What its Inbox shows the user: open questions and other waiting items; absent when its `status` did not answer. */
  waiting?: number
  /** Top-level conversations neither concluded nor running a turn; absent when its `status` did not answer or lacks it. */
  idle?: number
  /** Runs Watchdog reported failed in the last hour; absent while Watchdog is off there. */
  failed?: number
  /** Model providers whose login is failing; absent while Health is off there. */
  failingProviders?: string[]
  /** Commits on origin its clone lacks; absent while Update is off there. */
  behind?: number
  /** Extensions whose server facet failed to load. */
  brokenExtensions?: number
  /** Its HTTPS port on the tailnet, when Tailscale registered one: where a page opened over the tailnet reaches it. */
  tailnetPort?: number
  /**
   * Its origin under a domain of the user's own (`projects.names` in `api.ts`): where a page opened under `domain`
   * reaches it.
   */
  named?: { domain: string; origin: string }
  /** It is the hub: its folder is `fleet.primary` in user settings. */
  hub?: true
}

/** A project that ran on this machine before and runs no instance now, from its state home. */
export type StoppedProject = {
  name: string
  /** Its state home, `~/.ultimate/projects/<name>-<hash>`: what `forget` and `start` take. */
  home: string
  root?: string
  repo?: RunningProject['repo']
  /** The newest of its last opening and its conversations' inputs and answers. */
  lastActive?: number
  hub?: true
}

/**
 * No arguments → every running instance on this machine, this one included, in project order, then those of each
 * machine in `remotes`, in its order. `{ local: true }` → this machine's only: what another machine asks.
 */
export const ListAction = actionRef<{ local?: boolean } | null, RunningProject[]>(
  'projects',
  'list',
)

/** No arguments → every stopped project not forgotten since it last opened, most recently active first. */
export const StoppedAction = actionRef<null, StoppedProject[]>('projects', 'stopped')

/** `{ home }` → hides a stopped project from the rail until it opens again; its state home stays as it is. */
export const ForgetAction = actionRef<{ home: string }, Record<string, never>>('projects', 'forget')

/** `{ home }` → starts a stopped project with `mega start <root>`, returning what it printed. */
export const StartAction = actionRef<{ home: string }, { output: string }>('projects', 'start')

/** `{ pinned? }` → whether the rail stays open, shared by every instance on this machine; `pinned` sets it first. */
export const PinAction = actionRef<{ pinned?: boolean }, { pinned: boolean }>('projects', 'pin')
