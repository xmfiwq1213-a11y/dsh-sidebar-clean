/**
 * Sidebar Clean — keep the left sidebar tidy by default.
 *
 * DSH's sidebar owns its panel pins in memory. Its public UI exposes the
 * official "remove from sidebar" action, but no persistent "start collapsed"
 * setting. This client-only bundle reuses that same owner action: when the
 * sidebar is available, every registered panel except Plugins is moved into
 * More via the owner's setPinned(id, false). Plugins are neither disabled nor
 * uninstalled.
 */

const MODULE_ID = 'dsh-sidebar-clean'
const SIDEBAR_PACKAGE = '@deepseek-ai/dsh-client-ui-sidebar'
const SIDEBAR_SLOT = 'sidebar'
const PANEL_SLOT = 'sidebar.panellist'
const FIXED_PANEL_ID = 'plugins'

function isObject(value) {
  return typeof value === 'object' && value !== null
}

window.__ModuleLoader__.load({
  id: MODULE_ID,
  factory() {
    return {
      inject: ['slots'],
      apply(ctx) {
        let owner
        let face
        // Panel registration object -> the original in-memory panel is still
        // the one we tidied. This is what lets us respect a later manual pin.
        const managed = new Map()

        const locateOwner = () => {
          const entries = ctx.slots.entriesOfSlot(SIDEBAR_SLOT)
          const named = entries.find(entry => entry.module === SIDEBAR_PACKAGE
            && typeof entry.inject === 'function')
          if (named !== undefined) return named
          // Compatibility fallback for a sidebar entry registered outside a
          // Loader package: the sidebar cell has a single winning occupant.
          return entries.find(entry => typeof entry.inject === 'function')
        }

        const bindFace = (entry) => {
          try {
            const candidate = entry.inject()
            if (isObject(candidate) && typeof candidate.setPinned === 'function') {
              return candidate
            }
          } catch (error) {
            console.warn('[sidebar-clean] Could not read the sidebar pin controls.', error)
          }
          return undefined
        }

        const sync = () => {
          const nextOwner = locateOwner()
          if (nextOwner === undefined) return

          if (nextOwner !== owner) {
            const nextFace = bindFace(nextOwner)
            if (nextFace === undefined) return
            owner = nextOwner
            face = nextFace
            managed.clear()
          }

          const live = new Map()
          for (const entry of ctx.slots.entriesOfSlot(PANEL_SLOT)) {
            const id = entry.options?.id
            if (typeof id === 'string') live.set(id, entry)
          }

          for (const id of [...managed.keys()]) {
            if (!live.has(id)) managed.delete(id)
          }

          for (const [id, entry] of live) {
            if (id === FIXED_PANEL_ID) continue
            if (managed.get(id) === entry) continue
            // Only remove the pin. Availability, order, enablement and any
            // renderer state stay exactly as the contributing plugin set them.
            face.setPinned(id, false)
            managed.set(id, entry)
          }
        }

        // Both subscriptions are allowed before their slots exist. The slot
        // service notifies us when the sidebar or its panel list changes.
        ctx.effect(() => ctx.slots.subscribe(SIDEBAR_SLOT, sync), 'sidebar-clean: sidebar')
        ctx.effect(() => ctx.slots.subscribe(PANEL_SLOT, sync), 'sidebar-clean: panels')
        sync()
      },
    }
  },
})
