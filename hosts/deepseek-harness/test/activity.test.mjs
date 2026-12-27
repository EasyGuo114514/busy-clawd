import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { build } from 'esbuild'

const here = dirname(fileURLToPath(import.meta.url))
const entry = resolve(here, '../src/client/activity.ts')

const built = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  tsconfigRaw: '{}',
  write: false,
  logLevel: 'silent',
})
const { actForDshTool, createTracker, DONE_MS } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`)

const chatOf = (...nodes) => {
  const map = new Map(nodes.map((node, index) => [`n${index}`, node]))

  return { order: [...map.keys()], nodes: map }
}
const step = (status, blocks = []) => ({ kind: 'assistant-step', data: { status, blocks } })
const tool = (name, { callId = 'c1', running = true, isError = false } = {}) => ({
  kind: 'tool-call',
  data: { root: running ? { callId, name, phase: 'start' } : { kind: 'tool-result', callId, name, isError } },
})
const retry = inFlight => ({ kind: 'model-retry', data: { inFlight } })
const compaction = landed => ({ kind: 'manual-compaction', data: { compaction: landed ? { kind: 'compaction' } : null } })

const idle = { running: false, lastAgentError: null, awaitingFirstTurn: false }
const running = { running: true, lastAgentError: null, awaitingFirstTurn: false }

const trackerAt = (start = 0) => {
  const clock = { at: start }
  const tracker = createTracker({ now: () => clock.at, pick: () => 0 })

  return { tracker, clock }
}

test('knows the DSH tool names, in lower case, and falls back to the shared table', () => {
  const expected = {
    bash: 'command', pwsh: 'command',
    read: 'read', grep: 'read', glob: 'read', lsp: 'read', skill: 'read',
    edit: 'code', write: 'code', apply_patch: 'code', str_replace_editor: 'code',
    web_search: 'web', web_fetch: 'web',
    subagent: 'team', subagent_fork: 'team',
    send_message: 'reply', session_send_message: 'reply',
  }
  for (const [name, act] of Object.entries(expected)) assert.equal(actForDshTool(name), act, name)
  assert.equal(actForDshTool('Bash'), 'command')
  assert.equal(actForDshTool('todo_write'), undefined)
  assert.equal(actForDshTool('some_unknown_tool'), 'command')
})

test('runs a command while a shell tool is in flight', () => {
  const { tracker } = trackerAt()
  const doing = tracker.update(running, chatOf(step('running'), tool('bash')))

  assert.equal(doing.act, 'command')
  assert.equal(doing.task, 'command')
  assert.deepEqual(doing.helpers, [])
})

test('ponders before any desktop work, and thinks at his desk once there has been some', () => {
  const { tracker } = trackerAt()
  const before = tracker.update(running, chatOf(step('running', [{ kind: 'reasoning' }])))
  assert.equal(before.act, 'ponder')
  assert.equal(before.task, null)

  const after = tracker.update(running, chatOf(tool('bash', { running: false }), step('running', [{ kind: 'reasoning' }])))
  assert.equal(after.act, 'think')
  assert.equal(after.task, 'command')
})

test('writes a reply while text is streaming', () => {
  const { tracker } = trackerAt()
  const doing = tracker.update(running, chatOf(step('running', [{ kind: 'reasoning' }, { kind: 'text' }])))

  assert.equal(doing.act, 'reply')
})

test('gives each running subagent a mini, puts his own work first, and remembers one that failed', () => {
  const { tracker } = trackerAt()
  const alone = tracker.update(running, chatOf(step('running'), tool('subagent', { callId: 's1' })))
  assert.equal(alone.act, 'team')
  assert.deepEqual(alone.helpers, [0])
  assert.equal(alone.born, 1)

  const busy = tracker.update(running, chatOf(step('running'), tool('subagent', { callId: 's1' }), tool('bash', { callId: 'b1' })))
  assert.equal(busy.act, 'command')
  assert.deepEqual(busy.helpers, [0])

  const two = tracker.update(running, chatOf(step('running'), tool('subagent', { callId: 's1' }), tool('subagent_fork', { callId: 's2' })))
  assert.equal(two.act, 'team')
  assert.deepEqual(two.helpers, [0, 1])

  const failed = tracker.update(running, chatOf(step('running'), tool('subagent', { callId: 's1', running: false, isError: true }), tool('subagent_fork', { callId: 's2' })))
  assert.deepEqual(failed.helpers, [1])
  assert.deepEqual(failed.cut, [{ id: 0, how: 'failed' }])
})

test('gets stuck on a retry that is still in flight, and not on one that has ended', () => {
  const { tracker } = trackerAt()
  const inFlight = tracker.update(running, chatOf(step('running', [{ kind: 'reasoning' }]), retry(true)))
  assert.equal(inFlight.act, 'stuck')

  const settled = tracker.update(running, chatOf(step('running', [{ kind: 'reasoning' }]), retry(false)))
  assert.equal(settled.act, 'ponder')
})

test('compacts only while a manual compaction is open and the session is still running', () => {
  const { tracker } = trackerAt()
  const open = tracker.update(running, chatOf(step('running'), compaction(false)))
  assert.equal(open.act, 'compact')
  assert.equal(open.isCompacted, false)

  const landed = tracker.update(running, chatOf(step('running'), compaction(true)))
  assert.notEqual(landed.act, 'compact')
  assert.equal(landed.isCompacted, true)

  const stopped = tracker.update(idle, chatOf(step('settled'), compaction(false)))
  assert.notEqual(stopped.act, 'compact')
})

test('celebrates a response that ended well, and pauses or is lost when it did not', () => {
  const { tracker, clock } = trackerAt(1000)
  tracker.update(running, chatOf(step('running'), tool('bash')))

  clock.at = 1500
  const ended = tracker.update(idle, chatOf(step('settled'), tool('bash', { running: false })))
  assert.equal(ended.act, 'done')

  clock.at = 1500 + DONE_MS - 1
  assert.equal(tracker.update(idle, chatOf(step('settled'), tool('bash', { running: false }))).act, 'done')

  clock.at = 1500 + DONE_MS
  assert.equal(tracker.update(idle, chatOf(step('settled'), tool('bash', { running: false }))).act, 'idle')

  const errored = tracker.update({ running: false, lastAgentError: 'boom', awaitingFirstTurn: false }, chatOf(step('settled')))
  assert.equal(errored.act, 'lost')

  const interrupted = tracker.update(idle, chatOf(step('interrupted')))
  assert.equal(interrupted.act, 'pause')
})
