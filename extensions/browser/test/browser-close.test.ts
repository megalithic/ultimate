import type { ToolExecutionApi } from '@earendil-works/pi-durable'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ExtensionHost } from '../../../server/extensions.ts'
import { context } from '../../../server/harness.ts'
import * as processGroup from '../../../lib/process-group.ts'
import browserExtension from '../server.ts'

function makeMockBrowser(pid: number) {
  const page = {
    setDefaultTimeout() {},
    setDefaultNavigationTimeout() {},
    on() {},
    addInitScript: async () => {},
    goto: async () => null,
    evaluate: async () => undefined,
    title: async () => 'Mock',
    url: () => 'data:text/html,ok',
  } as unknown as Page
  const closeContext = vi.fn<() => Promise<void>>(async () => {})
  const browserRef: { current?: Browser } = {}
  const mockContext = {
    on() {},
    newPage: async () => page,
    close: closeContext,
    browser: () => browserRef.current!,
    request: { get: async () => ({ ok: () => false, text: async () => '' }) },
  } as unknown as BrowserContext
  const closeBrowser = vi.fn<() => Promise<void>>(async () => {})
  const getVersion = vi.fn<() => Promise<unknown>>(async () => ({}))
  const cdp = {
    send: async (method: string) =>
      method === 'Browser.getVersion'
        ? getVersion()
        : { processInfo: [{ type: 'browser', id: pid }] },
    detach: vi.fn<() => Promise<void>>(async () => {}),
  }
  const browser = {
    newBrowserCDPSession: async () => cdp,
    once() {},
    newContext: async () => ({ ...mockContext }),
    contexts: () => [],
    close: closeBrowser,
    isConnected: () => true,
  } as unknown as Browser
  browserRef.current = browser
  return { browser, closeBrowser, closeContext, getVersion, detach: cdp.detach }
}

function makeHost() {
  const closers: (() => Promise<void>)[] = []
  const notices: string[] = []
  const host = {
    home: '/tmp/ultimate-browser-close-test',
    projectRoot: '/tmp/ultimate-browser-close-test',
    resource: <T>(_name: string, create: () => T) => create(),
    onClose: (close: () => Promise<void>) => closers.push(close),
    notice: (message: string) => notices.push(message),
    system: () => ({ process: { url: 'http://127.0.0.1:1/' } }),
    implement() {},
  } as unknown as ExtensionHost
  return { host, closers, notices }
}

const api = { output() {} } as unknown as ToolExecutionApi
const call = { url: 'data:text/html,ok', steps: [], screenshot: false }

const never = () => new Promise<never>(() => {})
let hung = Promise.withResolvers<void>()

beforeEach(() => {
  hung = Promise.withResolvers<void>()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubEnv('ULTIMATE_CHROMIUM', process.execPath)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const hangs = () => {
  hung.resolve()
  return never()
}
async function afterCloseHangs(ms: number) {
  await hung.promise
  hung = Promise.withResolvers<void>()
  await vi.advanceTimersByTimeAsync(ms)
}

it('gives up on a context that will not close and keeps the browser for the next call, without a toast', async () => {
  const mock = makeMockBrowser(42420)
  mock.closeContext.mockImplementationOnce(hangs)
  const launch = vi.spyOn(chromium, 'launch').mockResolvedValue(mock.browser)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { host, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!

  const stuck = tool.execute(call, { ...api, conversationId: 7 } as ToolExecutionApi, context)
  await afterCloseHangs(5_000)
  expect((await stuck).isError).toBeFalsy()
  expect(mock.getVersion).toHaveBeenCalledOnce()
  expect(mock.closeBrowser).not.toHaveBeenCalled()
  expect(notices).toEqual([])
  expect(warn).toHaveBeenCalledWith(
    expect.stringMatching(/^browser: gave up closing a context of #7 after \d+ms; 1 abandoned/),
  )

  expect((await tool.execute(call, api, context)).isError).toBeFalsy()
  expect(launch).toHaveBeenCalledOnce()
  expect(mock.closeContext).toHaveBeenCalledTimes(2)
})

it('relaunches the browser once the third context is abandoned, after its running calls finish', async () => {
  const first = makeMockBrowser(42421)
  const second = makeMockBrowser(42422)
  first.closeContext.mockImplementation(hangs)
  const launch = vi
    .spyOn(chromium, 'launch')
    .mockResolvedValueOnce(first.browser)
    .mockResolvedValueOnce(second.browser)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { host, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!

  for (let abandoned = 1; abandoned <= 2; abandoned++) {
    const stuck = tool.execute(call, api, context)
    await afterCloseHangs(5_000)
    await stuck
  }
  expect(notices).toEqual([])
  expect(first.closeBrowser).not.toHaveBeenCalled()

  const goto = Promise.withResolvers<null>()
  const page = await first.browser.newContext().then((c) => c.newPage())
  vi.spyOn(page, 'goto').mockReturnValueOnce(goto.promise)
  const running = tool.execute(call, api, context)
  await vi.advanceTimersByTimeAsync(0)
  const third = tool.execute(call, api, context)
  await afterCloseHangs(5_000)
  await third
  expect(notices).toEqual([
    '3 browser contexts did not close within 5s; relaunching the browser once its running calls finish.',
  ])
  expect(first.closeBrowser).not.toHaveBeenCalled()

  expect((await tool.execute(call, api, context)).isError).toBeFalsy()
  expect(launch).toHaveBeenCalledTimes(2)
  expect(second.closeContext).toHaveBeenCalledOnce()

  first.closeContext.mockResolvedValue(undefined)
  goto.resolve(null)
  await running
  expect(first.closeBrowser).toHaveBeenCalledOnce()
})

it('counts only abandoned contexts still open toward a relaunch', async () => {
  const mock = makeMockBrowser(42425)
  const late: (() => void)[] = []
  mock.closeContext.mockImplementation(() => {
    hung.resolve()
    return new Promise<void>((closed) => late.push(closed))
  })
  const launch = vi.spyOn(chromium, 'launch').mockResolvedValue(mock.browser)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { host, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!

  for (let slow = 1; slow <= 4; slow++) {
    const stuck = tool.execute(call, api, context)
    await afterCloseHangs(5_000)
    await stuck
    late.shift()!()
  }
  expect(notices).toEqual([])
  expect(launch).toHaveBeenCalledOnce()
  expect(mock.closeBrowser).not.toHaveBeenCalled()
})

it('keeps the browser when it answers Browser.getVersion but its CDP session never detaches', async () => {
  const mock = makeMockBrowser(42426)
  vi.spyOn(chromium, 'launch').mockResolvedValue(mock.browser)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { host, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!
  await tool.execute(call, api, context)
  mock.detach.mockImplementation(never)
  mock.closeContext.mockImplementationOnce(hangs)

  const stuck = tool.execute(call, api, context)
  await afterCloseHangs(10_000)
  expect((await stuck).isError).toBeFalsy()
  expect(mock.getVersion).toHaveBeenCalledOnce()
  expect(mock.closeBrowser).not.toHaveBeenCalled()
  expect(notices).toEqual([])
})

it('relaunches at once when a context will not close and the browser stops responding', async () => {
  const first = makeMockBrowser(42423)
  const second = makeMockBrowser(42424)
  first.closeContext.mockImplementationOnce(hangs)
  first.getVersion.mockImplementationOnce(never)
  const launch = vi
    .spyOn(chromium, 'launch')
    .mockResolvedValueOnce(first.browser)
    .mockResolvedValueOnce(second.browser)
  const { host, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!

  const stuck = tool.execute(call, { ...api, conversationId: 9 } as ToolExecutionApi, context)
  await afterCloseHangs(10_000)
  expect((await stuck).isError).toBeFalsy()
  expect(first.closeBrowser).toHaveBeenCalledOnce()
  expect(notices).toEqual([
    'A browser context of #9 did not close within 5s and the browser stopped responding; relaunching the browser.',
  ])

  expect((await tool.execute(call, api, context)).isError).toBeFalsy()
  expect(launch).toHaveBeenCalledTimes(2)
})

it('SIGKILLs the browser process group when browser.close() times out on relaunch or host close', async () => {
  const pid = 42424
  const start = 'boot-id:12345'
  const identify = vi.spyOn(processGroup, 'identify').mockReturnValue(start)
  const kill = vi.spyOn(process, 'kill').mockImplementation(() => true)

  const relaunchMock = makeMockBrowser(pid)
  relaunchMock.closeContext.mockImplementationOnce(hangs)
  relaunchMock.getVersion.mockImplementationOnce(never)
  const hostCloseMock = makeMockBrowser(pid)
  vi.spyOn(chromium, 'launch')
    .mockResolvedValueOnce(relaunchMock.browser)
    .mockResolvedValueOnce(hostCloseMock.browser)

  const { host, closers, notices } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!

  const relaunchCloseStarted = Promise.withResolvers<void>()
  relaunchMock.closeBrowser.mockImplementationOnce(() => {
    relaunchCloseStarted.resolve()
    return new Promise(() => {})
  })
  const relaunchCall = tool.execute(call, api, context)
  await afterCloseHangs(10_000)
  await relaunchCloseStarted.promise
  expect(kill).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(5_000)
  expect((await relaunchCall).isError).toBeFalsy()
  expect(kill).toHaveBeenCalledWith(-pid, 'SIGKILL')
  expect(notices.at(-1)).toContain('Closing the wedged browser failed')

  kill.mockClear()
  expect((await tool.execute(call, api, context)).isError).toBeFalsy()
  const hostCloseStarted = Promise.withResolvers<void>()
  hostCloseMock.closeBrowser.mockImplementationOnce(() => {
    hostCloseStarted.resolve()
    return new Promise(() => {})
  })
  const closing = Promise.all(closers.map((close) => close()))
  await hostCloseStarted.promise
  expect(kill).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(5_000)
  await closing
  expect(kill).toHaveBeenCalledWith(-pid, 'SIGKILL')
  expect(notices.at(-1)).toContain('Closing the browser failed')
  expect(identify).toHaveBeenCalledWith(pid)
})

it('does not SIGKILL a reused pid if the process identity changed before close timed out', async () => {
  const pid = 42425
  const identify = vi
    .spyOn(processGroup, 'identify')
    .mockReturnValueOnce('boot-id:original')
    .mockReturnValueOnce('boot-id:reused')
  const kill = vi.spyOn(process, 'kill').mockImplementation(() => true)
  const mock = makeMockBrowser(pid)
  mock.closeBrowser.mockReturnValue(new Promise(() => {}))
  vi.spyOn(chromium, 'launch').mockResolvedValueOnce(mock.browser)

  const { host, closers } = makeHost()
  const tool = browserExtension(host).tools!.find((t) => t.name === 'browser')!
  await tool.execute(call, api, context)

  const closing = Promise.all(closers.map((close) => close()))
  await vi.advanceTimersByTimeAsync(5_000)
  await closing
  expect(identify).toHaveBeenCalledTimes(2)
  expect(kill).not.toHaveBeenCalled()
})
