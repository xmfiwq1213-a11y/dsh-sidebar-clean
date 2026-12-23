import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// Importing the browser module only registers its factory with the loader.
let descriptor
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      descriptor = value
    },
  },
}
await import('../client.js')
delete globalThis.window

class FakeSlots {
  constructor() {
    this.records = new Map()
    this.listeners = new Map()
  }

  entriesOfSlot(name) {
    return this.records.get(name) ?? []
  }

  subscribe(name, listener) {
    let set = this.listeners.get(name)
    if (set === undefined) {
      set = new Set()
      this.listeners.set(name, set)
    }
    set.add(listener)
    return () => set.delete(listener)
  }

  replace(name, entries) {
    this.records.set(name, entries)
    for (const listener of this.listeners.get(name) ?? []) listener()
  }
}

function makeFace() {
  const pinned = new Set(['plugins'])
  const calls = []
  return {
    pinned,
    calls,
    setPinned(id, nextPinned) {
      calls.push([id, nextPinned])
      if (id === 'plugins') return
      if (nextPinned) pinned.add(id)
      else pinned.delete(id)
    },
  }
}

function panel(id, extra = {}) {
  return { options: { id }, ...extra }
}

function setup() {
  const slots = new FakeSlots()
  const sidebarEntry = {
    module: '@deepseek-ai/dsh-client-ui-sidebar',
    options: { id: 'sidebar' },
    inject: () => face,
  }
  const face = makeFace()
  slots.replace('sidebar', [sidebarEntry])
  slots.replace('sidebar.panellist', [
    panel('plugins'),
    panel('dsh-market'),
    panel('schedules'),
    panel('image-gen'),
    panel('forge-review'),
    panel('skill-explorer'),
    panel('mnemon'),
  ])
  const disposers = []
  const ctx = {
    slots,
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
    },
  }
  const plugin = descriptor.factory()
  return { slots, sidebarEntry, face, ctx, plugin, disposers }
}

test('registers a client-only plugin that injects the slots service', () => {
  assert.equal(descriptor.id, 'dsh-sidebar-clean')
  const { plugin } = setup()
  assert.deepEqual(plugin.inject, ['slots'])
  assert.equal(typeof plugin.apply, 'function')
})

test('initial load unpins every registered panel except plugins', () => {
  const { plugin, ctx, face } = setup()
  plugin.apply(ctx)
  assert.deepEqual(face.calls, [
    ['dsh-market', false],
    ['schedules', false],
    ['image-gen', false],
    ['forge-review', false],
    ['skill-explorer', false],
    ['mnemon', false],
  ])
  assert.deepEqual([...face.pinned], ['plugins'])
})

test('a panel registered after the plugin loads is tucked into More', () => {
  const { plugin, ctx, slots, face } = setup()
  plugin.apply(ctx)
  face.pinned.add('later-panel')
  slots.replace('sidebar.panellist', [
    ...slots.entriesOfSlot('sidebar.panellist'),
    panel('later-panel'),
  ])
  assert.deepEqual(face.calls.at(-1), ['later-panel', false])
  assert.equal(face.pinned.has('later-panel'), false)
})

test('a manual re-pin in the same page session is respected', () => {
  const { plugin, ctx, slots, face } = setup()
  plugin.apply(ctx)
  // The user opens More and pins Visual Studio again.
  face.setPinned('image-gen', true)
  const callsAfterPin = face.calls.length
  // Later slot traffic must not undo that choice while the registration lives.
  slots.replace('sidebar.panellist', [
    ...slots.entriesOfSlot('sidebar.panellist'),
    panel('fresh-panel'),
  ])
  assert.deepEqual(face.calls.slice(callsAfterPin), [['fresh-panel', false]])
  assert.equal(face.pinned.has('image-gen'), true)
})

test('a re-registered panel is treated as a new registration', () => {
  const { plugin, ctx, slots, face } = setup()
  plugin.apply(ctx)
  face.setPinned('image-gen', true)
  slots.replace('sidebar.panellist', slots.entriesOfSlot('sidebar.panellist')
    .map(entry => entry.options.id === 'image-gen' ? panel('image-gen') : entry))
  assert.equal(face.pinned.has('image-gen'), false)
})

test('plugins never gets an unpin request, including when re-registered', () => {
  const { plugin, ctx, slots, face } = setup()
  plugin.apply(ctx)
  face.pinned.add('plugins')
  slots.replace('sidebar.panellist', slots.entriesOfSlot('sidebar.panellist')
    .map(entry => entry.options.id === 'plugins' ? panel('plugins') : entry))
  assert.equal(face.calls.some(([id]) => id === 'plugins'), false)
  assert.equal(face.pinned.has('plugins'), true)
})

test('a replaced sidebar owner resets and tidies its fresh pin state', () => {
  const { plugin, ctx, slots, face } = setup()
  plugin.apply(ctx)
  const replacement = makeFace()
  replacement.pinned.add('mnemon')
  const newOwner = {
    module: '@deepseek-ai/dsh-client-ui-sidebar',
    options: { id: 'sidebar' },
    inject: () => replacement,
  }
  slots.replace('sidebar', [newOwner])
  assert.equal(replacement.pinned.has('mnemon'), false)
  assert.equal(replacement.pinned.has('plugins'), true)
  assert.equal(face.calls.length, 6)
})

test('no sidebar owner yet is harmless and syncs when it appears', () => {
  const slots = new FakeSlots()
  slots.replace('sidebar.panellist', [panel('plugins'), panel('schedules')])
  const ctx = { slots, effect(fn) { fn() } }
  descriptor.factory().apply(ctx)
  const face = makeFace()
  face.pinned.add('schedules')
  slots.replace('sidebar', [{
    module: '@deepseek-ai/dsh-client-ui-sidebar',
    options: { id: 'sidebar' },
    inject: () => face,
  }])
  assert.deepEqual(face.calls, [['schedules', false]])
})

test('cleanup removes both subscriptions and stops touching pins', () => {
  const { plugin, ctx, slots, face, disposers } = setup()
  plugin.apply(ctx)
  assert.equal(disposers.length, 2)
  for (const dispose of disposers) dispose()
  face.calls.length = 0
  face.pinned.add('new-after-disable')
  slots.replace('sidebar.panellist', [
    ...slots.entriesOfSlot('sidebar.panellist'),
    panel('new-after-disable'),
  ])
  assert.deepEqual(face.calls, [])
  assert.equal(face.pinned.has('new-after-disable'), true)
})

test('manifest is publishable, dependency-free, and points at existing files', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, 'dsh-sidebar-clean')
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.license, 'MIT')
  assert.deepEqual(pkg.dependencies, undefined)
  assert.deepEqual(pkg.dsh.client.inject, ['@deepseek-ai/dsh-client-ui-sidebar'])
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg',
    'locale/zh.json', 'locale/en.json', 'README.md', 'README.en.md']) {
    const listed = pkg.files.some(entry => entry === file
      || (entry === 'locale/*.json' && file.startsWith('locale/')))
    assert.ok(listed, file)
    await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
  }
})
