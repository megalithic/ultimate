import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { machineHostname } from '../../../lib/machine.ts'
import { actions, list, stopped } from '../server.ts'
import type { ExtensionHost } from '../../../server/extensions.ts'
import { apis, temp, createTestExtensionHost } from '../../../test/helpers.ts'
import { Names } from '../api.ts'

it('refuses agent-sourced project starts through UI automation', async () => {
  await expect(
    actions.start({ home: '/h/old' }, {
      by: { source: 'agent' },
      caller: 'ui',
    } as never),
  ).rejects.toThrow("Start is the user's")
})

it('lists running projects with each one’s stats from its status, this one’s too, and one that fails without them', async () => {
  const asked: unknown[] = []
  const other = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk))
    request.on('end', () => {
      asked.push(JSON.parse(body))
      response.setHeader('Content-Type', 'application/json')
      response.end(
        JSON.stringify({
          result: {
            busy: 2,
            idle: 4,
            questions: { count: 1 },
            failures: [{}],
            providers: [null, { provider: 'a', state: 'ok' }, { provider: 'b', state: 'failing' }],
            head: { behind: 3 },
            extensions: [{ name: 'x' }, { name: 'y', error: 'SyntaxError' }],
          },
        }),
      )
    })
  })
  await new Promise<void>((done) => other.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(other.address() as AddressInfo).port}`
  const userHome = await temp('ultimate-projects-')
  const invoked: unknown[] = []
  const host = createTestExtensionHost({
    ...apis(),
    userHome,
    projects: async () => [
      { name: 'down', current: false, running: { pid: 1, url: 'http://127.0.0.1:1' } },
      { name: 'stopped', current: false },
      { name: 'here', current: true },
      { name: 'other', current: false, running: { pid: 3, url } },
    ],
    system: () => ({ process: { url: 'http://127.0.0.1:4747' } }),
    invoke: async (...call: unknown[]) => {
      invoked.push(call.slice(0, 3))
      return { busy: 1, idle: 0, questions: { count: 3 }, extensions: [] }
    },
  })
  try {
    // Without a Tailscale registry nothing is on the tailnet.
    expect(await list(host, new AbortController().signal)).toEqual([
      { name: 'down', url: 'http://127.0.0.1:1', current: false },
      {
        name: 'here',
        url: 'http://127.0.0.1:4747',
        current: true,
        busy: 1,
        idle: 0,
        questions: 3,
        brokenExtensions: 0,
      },
      {
        name: 'other',
        url,
        current: false,
        busy: 2,
        idle: 4,
        questions: 1,
        failed: 1,
        failingProviders: ['b'],
        behind: 3,
        brokenExtensions: 1,
      },
    ])
    // Failures count only from the last hour.
    const since = (asked[0] as { args: { since: number } }).args.since
    expect(Date.now() - since).toBeGreaterThanOrEqual(60 * 60_000)
    expect(Date.now() - since).toBeLessThan(2 * 60 * 60_000)
    expect(invoked).toEqual([['status', 'status', { since: expect.any(Number) }]])
  } finally {
    other.close()
  }
})

it('names the Tailscale port of each project the registry knows, for pages opened over the tailnet', async () => {
  const userHome = await temp('ultimate-projects-')
  await mkdir(join(userHome, '.ultimate'))
  await writeFile(
    join(userHome, '.ultimate/tailscale.json'),
    JSON.stringify({ ports: { '/work/here': { port: 4752 }, '/work/other': { port: 'x' } } }),
  )
  const host = createTestExtensionHost({
    ...apis(),
    userHome,
    projects: async () => [
      { name: 'here', root: '/work/here', current: true },
      {
        name: 'other',
        root: '/work/other',
        current: false,
        running: { pid: 2, url: 'http://127.0.0.1:1' },
      },
      {
        name: 'unpublished',
        root: '/work/unpublished',
        current: false,
        running: { pid: 3, url: 'http://127.0.0.1:2' },
      },
    ],
    system: () => ({ process: { url: 'http://127.0.0.1:4747' } }),
    invoke: async () => ({ busy: 0, questions: { count: 0 } }),
  })
  const projects = await list(host, new AbortController().signal)
  // Only a numeric port counts; a project the registry does not hold, or holds without one, has none.
  expect(projects.map(({ name, tailnetPort }) => [name, tailnetPort])).toEqual([
    ['here', 4752],
    ['other', undefined],
    ['unpublished', undefined],
  ])
})

it('names each project its provider of projects.names knows, and none without a provider or an answer', async () => {
  const userHome = await temp('ultimate-projects-')
  const provided = new Map<string, unknown>()
  const host = createTestExtensionHost({
    userHome,
    ...apis(provided),
    projects: async () => [
      { name: 'here', root: '/work/here', current: true },
      {
        name: 'other',
        root: '/work/other',
        current: false,
        running: { pid: 2, url: 'http://127.0.0.1:1' },
      },
    ],
    system: () => ({ process: { url: 'http://127.0.0.1:4747' } }),
    invoke: async () => ({ busy: 0, questions: { count: 0 } }),
  })
  const named = async () =>
    (await list(host, new AbortController().signal)).map((project) => [project.name, project.named])
  expect(await named()).toEqual([
    ['here', undefined],
    ['other', undefined],
  ])
  const asked: string[][] = []
  host.implement(Names, {
    names: async (roots) => {
      asked.push(roots)
      return {
        domain: 'example.dev',
        origins: { '/work/here': 'https://here.laptop.example.dev', '/work/gone': 'https://x.dev' },
      }
    },
  })
  expect(await named()).toEqual([
    ['here', { domain: 'example.dev', origin: 'https://here.laptop.example.dev' }],
    ['other', undefined],
  ])
  expect(asked).toEqual([['/work/here', '/work/other']])
  const notices: string[] = []
  Object.assign(host, { notice: (message: string) => void notices.push(message) })
  for (const names of [
    async () => undefined,
    async () => Promise.reject(new Error('unread')),
    () => {
      throw new Error('broken')
    },
  ]) {
    host.implement(Names, { names })
    expect(await named()).toEqual([
      ['here', undefined],
      ['other', undefined],
    ])
  }
  expect(notices).toEqual(['Project names: Error: unread', 'Project names: Error: broken'])
})

it('adds each machine in remotes with its own running projects, and lists one that does not answer as offline', async () => {
  const asked: unknown[] = []
  const laptop = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk))
    request.on('end', () => {
      asked.push([request.url, JSON.parse(body)])
      response.setHeader('Content-Type', 'application/json')
      response.end(
        JSON.stringify({
          result: [
            {
              name: 'my-app',
              url: 'http://127.0.0.1:4747',
              current: true,
              tailnetPort: 4747,
              named: { domain: 'example.dev', origin: 'https://my-app.laptop.example.dev' },
              busy: 1,
              questions: 0,
              idle: 2,
              failingProviders: ['b', 3],
              behind: 'x',
              failed: -1,
            },
            { name: 'scratch', url: 'http://127.0.0.1:4748', current: false },
            {
              name: 'spoofed',
              url: 'http://127.0.0.1:4749',
              current: false,
              tailnetPort: 4749,
              named: { domain: 'example.dev', origin: 'https://elsewhere.test' },
            },
            { name: 'looped', url: 'https://x', current: false, tailnetPort: 1, machine: 'other' },
            { name: 'unnamed', url: 'https://y', current: false, tailnetPort: 2, machine: '' },
            { name: 'badport', url: 'http://127.0.0.1:1', current: false, tailnetPort: 65_536 },
          ],
        }),
      )
    })
  })
  await new Promise<void>((done) => laptop.listen(0, '127.0.0.1', done))
  const port = (laptop.address() as AddressInfo).port
  const stalled = createServer(() => {})
  await new Promise<void>((done) => stalled.listen(0, '127.0.0.1', done))
  const stalledPort = (stalled.address() as AddressInfo).port
  const userHome = await temp('ultimate-projects-')
  await mkdir(join(userHome, '.ultimate'))
  await writeFile(
    join(userHome, '.ultimate/settings.json'),
    JSON.stringify({
      remotes: {
        [machineHostname()]: { here: 'http://127.0.0.1:9' },
        broken: { bad: 'laptop' },
        laptop: {
          stalled: `http://127.0.0.1:${stalledPort}`,
          'my-app': `http://127.0.0.1:${port}/`,
        },
        tower: { game: 'http://127.0.0.1:9/' },
      },
    }),
  )
  const host = createTestExtensionHost({
    ...apis(),
    userHome,
    projects: async () => [{ name: 'here', current: true }],
    system: () => ({ process: { url: 'http://127.0.0.1:4747' } }),
    invoke: async () => ({ busy: 0, questions: { count: 0 } }),
  })
  try {
    const signal = new AbortController().signal
    // A machine answers through any of its entries, even with a stalled one listed first; only its own projects
    // published on its tailnet are listed, over HTTPS on the host it was reached on. Rows it got from other machines,
    // this machine's own remotes entry and an address that is no URL are left out, and so is a name outside its domain.
    expect(await list(host, signal)).toEqual([
      { name: 'here', url: 'http://127.0.0.1:4747', current: true, busy: 0, questions: 0 },
      {
        name: 'my-app',
        url: 'https://127.0.0.1:4747',
        current: false,
        machine: 'laptop',
        named: { domain: 'example.dev', origin: 'https://my-app.laptop.example.dev' },
        busy: 1,
        questions: 0,
        idle: 2,
      },
      { name: 'spoofed', url: 'https://127.0.0.1:4749', current: false, machine: 'laptop' },
      { name: 'game', url: 'http://127.0.0.1:9', current: false, machine: 'tower', offline: true },
    ])
    expect(asked).toEqual([['/api/extensions/projects/actions/list', { args: { local: true } }]])
    expect(await list(host, signal, true)).toEqual([
      { name: 'here', url: 'http://127.0.0.1:4747', current: true, busy: 0, questions: 0 },
    ])
  } finally {
    laptop.close()
    stalled.closeAllConnections()
    stalled.close()
  }
})

it('lists the remotes entries of a machine without the projects list, with each entry’s own status', async () => {
  const older = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json')
    const listing = request.url?.endsWith('/projects/actions/list')
    response.statusCode = listing ? 404 : 200
    response.end(
      JSON.stringify(
        listing
          ? { error: 'Unknown extension action' }
          : { result: { busy: 1, questions: { count: 2 } } },
      ),
    )
  })
  await new Promise<void>((done) => older.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(older.address() as AddressInfo).port}`
  const userHome = await temp('ultimate-projects-')
  await mkdir(join(userHome, '.ultimate'))
  await writeFile(
    join(userHome, '.ultimate/settings.json'),
    JSON.stringify({ remotes: { 'old-box': { bot: `${url}/` } } }),
  )
  const host = createTestExtensionHost({
    ...apis(),
    userHome,
    projects: async () => [],
    system: () => ({ process: { url: 'http://127.0.0.1:4747' } }),
    invoke: async () => ({ busy: 0, questions: { count: 0 } }),
  })
  try {
    expect(await list(host, new AbortController().signal)).toEqual([
      { name: 'bot', url, current: false, machine: 'old-box', busy: 1, questions: 2 },
    ])
  } finally {
    older.close()
  }
})

it('lists stopped projects newest first, hides a forgotten one until it opens again, and marks the hub', async () => {
  const userHome = await temp('ultimate-projects-')
  await mkdir(join(userHome, '.ultimate'))
  await writeFile(
    join(userHome, '.ultimate/settings.json'),
    JSON.stringify({ fleet: { primary: '~/hub' } }),
  )
  const registry = [
    { name: 'here', home: '/h/here', current: true, conversations: [] },
    {
      name: 'running',
      home: '/h/running',
      current: false,
      running: { pid: 2, url: 'http://127.0.0.1:1' },
      conversations: [],
    },
    {
      name: 'old',
      home: '/h/old',
      root: '/work/old',
      openedAt: 100,
      current: false,
      conversations: [{ inputAt: 300, answerAt: 400 }],
    },
    {
      name: 'hub',
      home: '/h/hub',
      root: join(userHome, 'hub'),
      openedAt: 1_000,
      current: false,
      conversations: [],
    },
  ]
  const host = { userHome, projects: async () => registry } as unknown as ExtensionHost
  const context = { host } as unknown as Parameters<typeof actions.forget>[1]
  expect(await stopped(host)).toEqual([
    { name: 'hub', home: '/h/hub', root: join(userHome, 'hub'), lastActive: 1_000, hub: true },
    { name: 'old', home: '/h/old', root: '/work/old', lastActive: 400 },
  ])

  await actions.forget({ home: '/h/old' }, context)
  expect((await stopped(host)).map(({ name }) => name)).toEqual(['hub'])
  await expect(actions.forget({ home: '/h/running' }, context)).rejects.toThrow('is running')

  registry[2].openedAt = Date.now() + 1
  expect((await stopped(host)).map(({ name }) => name)).toEqual(['old', 'hub'])
})
