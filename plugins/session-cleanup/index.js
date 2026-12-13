/**
 * Session cleanup — Host half.
 *
 * The Harness persistence seam deliberately has no deletion API ("logs
 * accumulate under root until removed externally"), and the workspace
 * registry only ungroups sessions. This plugin owns the one destructive
 * operation the GUI is missing: delete a session's log directory, its
 * projection-cache record, and its workspace/archive/pin records.
 *
 * The Client half posts to `/api/session-cleanup/delete`; the route is served
 * by the same Web carrier as the GUI, so the browser call stays same-origin.
 */
import { mkdir, readdir, readFile, rm, stat as statPath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

export const name = 'session-cleanup'

/** Hard dependencies: no route without the Web carrier, no deletion without storage. */
export const inject = ['webServer', 'sessionPersistence', 'workspaceRegistry']

const ROUTE_PATH = '/api/session-cleanup/delete'
const MAX_BODY_BYTES = 64 * 1024
const MAX_IDS_PER_CALL = 20
const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}$/
const CURRENT_LOG_FILE = /^session(\.[A-Za-z0-9]+)?\.jsonl(\.zstd)?$/
const STOP_WAIT_TIMEOUT_MS = 20_000
const STOP_POLL_INTERVAL_MS = 200

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    ...headers,
  })
  res.end(JSON.stringify(body))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      req.destroy()
      return null
    }
    chunks.push(buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return null
  try {
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Cross-site fence: a browser POST always carries Sec-Fetch-Site and Origin.
 * Requests without either header come from local tooling and are allowed.
 */
function isSameOriginRequest(req) {
  const site = req.headers['sec-fetch-site']
  if (typeof site === 'string' && site === 'cross-site') return false
  const origin = req.headers.origin
  if (typeof origin !== 'string' || origin === '' || origin === 'null') return true
  const host = req.headers.host
  if (typeof host !== 'string' || host === '') return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Ask the composed providers (turn, jobs, subagents, schedules) what still runs. */
async function sessionActivity(ctx, sessionId) {
  try {
    return await ctx.waterfall('workspace/session-activity', { sessionId }, () => Promise.resolve([]))
  } catch (error) {
    console.warn(`[session-cleanup] activity check failed for ${sessionId}:`, error)
    return []
  }
}

/** Whether the session's own agent still has an open turn. */
async function hasRunningTurn(ctx, sessionId) {
  const controller = ctx.get('sessionController')
  if (controller !== undefined) {
    try {
      const state = await controller.state({ sessionId }, AbortSignal.timeout(5_000))
      return state?.running === true
    } catch (error) {
      console.warn(`[session-cleanup] state read failed for ${sessionId}:`, error)
    }
  }
  const agent = ctx.get('agents')?.get(sessionId)
  return agent !== undefined && agent.status === 'running'
}

/**
 * Stop every family of running work through the same event the archive flow
 * uses, then wait until the turn, jobs, subagents, and reminders are quiet.
 * The stop providers discard the queued inbox, so a cancelled turn cannot be
 * woken again by pending input.
 */
async function stopSessionWork(ctx, sessionId) {
  const warnings = []
  let activity = await sessionActivity(ctx, sessionId)
  let running = await hasRunningTurn(ctx, sessionId)
  if (activity.length === 0 && !running) return { stopped: true, warnings }

  try {
    await ctx.parallel('workspace/session-stop', { sessionId })
  } catch (error) {
    warnings.push(`stop: ${error instanceof Error ? error.message : String(error)}`)
  }

  const deadline = Date.now() + STOP_WAIT_TIMEOUT_MS
  while (Date.now() < deadline) {
    await delay(STOP_POLL_INTERVAL_MS)
    activity = await sessionActivity(ctx, sessionId)
    running = await hasRunningTurn(ctx, sessionId)
    if (activity.length === 0 && !running) return { stopped: true, warnings }
  }
  return {
    stopped: false,
    warnings,
    activity: activity.map((entry) => entry.kind),
  }
}

/** Flush the live session so no buffered append is pending when its log goes. */
async function flushSession(ctx, sessionId) {
  const store = ctx.get('sessions')
  const session = store?.get(sessionId)
  if (session === undefined) return
  try {
    await store.flush(session)
  } catch (error) {
    console.warn(`[session-cleanup] flush failed for ${sessionId}:`, error)
  }
}

/** The Harness home that stores session logs and projection-cache records. */
function dshHomeDirectory() {
  return typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
}

/**
 * Ids whose data was deleted while the Session object is still live in the
 * Host. The Client cannot see a log difference, but the Host keeps listing a
 * live Session from memory, so clients need this ledger to drop the ghost row.
 */
const deletedSessionIds = new Set()
const DELETED_LEDGER_LIMIT = 500

function deletedLedgerPath() {
  return join(dshHomeDirectory(), 'storages', 'session-cleanup', 'deleted.json')
}

async function persistDeletedLedger() {
  try {
    const path = deletedLedgerPath()
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, JSON.stringify({ ids: [...deletedSessionIds] }), 'utf8')
  } catch (error) {
    console.warn('[session-cleanup] deleted ledger write failed:', error)
  }
}

/**
 * Load the ledger and reconcile it with the live Session store: a live
 * Session with committed events but no persistence record is a deleted ghost;
 * ids for Sessions that are no longer live are dropped (after a Host restart
 * the ghost is gone entirely).
 */
async function reconcileDeletedLedger(ctx) {
  try {
    const parsed = JSON.parse(await readFile(deletedLedgerPath(), 'utf8'))
    if (Array.isArray(parsed?.ids)) {
      for (const id of parsed.ids) if (typeof id === 'string') deletedSessionIds.add(id)
    }
  } catch {
    /* no ledger yet */
  }
  const sessions = ctx.get('sessions')
  const live = sessions === undefined ? [] : sessions.list()
  for (const session of live) {
    if (deletedSessionIds.has(session.id)) continue
    if (session.seq === 0) continue
    let snapshot
    try {
      snapshot = await ctx.sessionPersistence.stat(session.id)
    } catch {
      continue
    }
    if (snapshot !== undefined) {
      // The id exists in storage again, so it is not a deletion tombstone.
      deletedSessionIds.delete(session.id)
      continue
    }
    deletedSessionIds.add(session.id)
  }
  const ids = [...deletedSessionIds]
  if (ids.length > DELETED_LEDGER_LIMIT) {
    deletedSessionIds.clear()
    for (const id of ids.slice(-DELETED_LEDGER_LIMIT)) deletedSessionIds.add(id)
  }
  await persistDeletedLedger()
}

/**
 * Drop archived ids whose Session no longer exists (deleted while the process
 * was running). A fresh process has no in-memory ghost for them, so the
 * registry can let them go instead of accumulating dangling ids.
 */
async function pruneDanglingArchived(ctx) {
  const registry = ctx.workspaceRegistry
  const archived = Array.isArray(registry.archivedSessionIds) ? [...registry.archivedSessionIds] : []
  if (archived.length === 0) return
  const sessions = ctx.get('sessions')
  for (const id of archived) {
    if (sessions?.get(id) !== undefined) continue
    let snapshot
    try {
      snapshot = await ctx.sessionPersistence.stat(id)
    } catch {
      continue
    }
    if (snapshot !== undefined) continue
    const located = await findSessionLogById(id)
    if (located.ambiguous === true || located.path !== null) continue
    try {
      await registry.unarchiveSession(id)
    } catch (error) {
      console.warn(`[session-cleanup] archived id cleanup failed for ${id}:`, error)
    }
  }
}

/**
 * Locate one session's log when `stat` cannot read it, as with a corrupt
 * header. This is the cleanup path for exactly the sessions a reader refuses,
 * so an unreadable log must not make the directory undeletable.
 */
async function findSessionLogById(sessionId) {
  const root = join(dshHomeDirectory(), 'sessions')
  const projects = await readdir(root, { withFileTypes: true }).catch(() => [])
  let found
  for (const project of projects) {
    if (!project.isDirectory()) continue
    if (!project.name.startsWith('--') && project.name !== '_no-cwd') continue
    const directory = join(root, project.name, sessionId)
    const files = await readdir(directory).catch(() => null)
    if (files === null) continue
    const log = files.find((name) => CURRENT_LOG_FILE.test(name))
    if (log === undefined) continue
    if (found !== undefined) return { ambiguous: true }
    found = join(directory, log)
  }
  return found === undefined ? { path: null } : { path: found }
}

async function sessionLogPath(ctx, sessionId) {
  try {
    const snapshot = await ctx.sessionPersistence.stat(sessionId)
    const location = snapshot?.location
    if (location !== undefined && location !== null && typeof location.path === 'string') {
      return { path: location.path }
    }
    return { path: null }
  } catch (error) {
    console.warn(`[session-cleanup] stat failed for ${sessionId}; scanning the sessions root`, error)
    return await findSessionLogById(sessionId)
  }
}

/**
 * Delete the on-disk session directory that holds one persisted log.
 * Refuses any path whose layout this plugin does not recognize, so a storage
 * backend change can never turn this into a broader recursive delete.
 */
async function deleteSessionDirectory(ctx, sessionId) {
  const located = await sessionLogPath(ctx, sessionId)
  if (located.ambiguous === true) {
    return { removed: false, refused: true, detail: `multiple session directories named ${sessionId}` }
  }
  if (located.path === null || located.path === undefined) {
    return { removed: false, detail: 'no-materialized-log' }
  }
  const filePath = located.path
  const sessionDirectory = dirname(filePath)
  const projectDirectory = basename(dirname(sessionDirectory))
  if (basename(sessionDirectory) !== sessionId) {
    return { removed: false, refused: true, detail: `unexpected session directory: ${sessionDirectory}` }
  }
  if (!projectDirectory.startsWith('--') && projectDirectory !== '_no-cwd') {
    return { removed: false, refused: true, detail: `unexpected project directory: ${sessionDirectory}` }
  }
  if (!CURRENT_LOG_FILE.test(basename(filePath))) {
    return { removed: false, refused: true, detail: `unexpected log file: ${filePath}` }
  }
  await rm(sessionDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 })
  return { removed: true }
}

/** Drop the cached projection checkpoint for the session, if one exists. */
async function deleteProjectionCache(ctx, sessionId) {
  let removed = false
  try {
    const domain = ctx.get('storageDomain')?.get('session_projcache')
    const table = domain?.table('sessions')
    if (table !== undefined) removed = await table.delete(sessionId)
  } catch (error) {
    console.warn(`[session-cleanup] projection cache delete failed for ${sessionId}:`, error)
  }
  try {
    const home = dshHomeDirectory()
    const cacheFile = join(home, 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
    const existing = await statPath(cacheFile).catch(() => undefined)
    if (existing !== undefined) {
      await rm(cacheFile, { force: true })
      removed = true
    }
  } catch (error) {
    console.warn(`[session-cleanup] projection cache file delete failed for ${sessionId}:`, error)
  }
  return removed
}

/**
 * Remove every workspace, archive, and pin record that names the session.
 * The id stays archived: an archived Session is hidden by the sidebar, and a
 * deleted Session can never be un-archived meaningfully again.
 */
async function deleteWorkspaceRecords(ctx, sessionId) {
  const registry = ctx.workspaceRegistry
  const warnings = []
  try {
    // The archive write is the durable hide; for an already archived id it is
    // a no-op, and stopActivity keeps it consistent with the stop above.
    await registry.archiveSession(sessionId, { stopActivity: true })
  } catch (error) {
    warnings.push(`archive: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    await registry.unpinSession(sessionId)
  } catch (error) {
    warnings.push(`unpin: ${error instanceof Error ? error.message : String(error)}`)
  }
  const detachedFrom = []
  for (const workspace of registry.list()) {
    if (!workspace.sessionIds.includes(sessionId)) continue
    try {
      await workspace.detachSession(sessionId)
      detachedFrom.push(workspace.id)
    } catch (error) {
      warnings.push(`detach ${workspace.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { detachedFrom, warnings }
}

/**
 * Delete one session. Running work is stopped first; the log goes next, so a
 * failure before the registry writes leaves a visible row instead of an
 * invisible orphan.
 */
async function deleteSession(ctx, rawId) {
  if (typeof rawId !== 'string' || !SESSION_ID_PATTERN.test(rawId)) {
    return { id: typeof rawId === 'string' ? rawId : String(rawId), status: 'refused', reason: 'invalid-id' }
  }
  const sessionId = rawId

  const stop = await stopSessionWork(ctx, sessionId)
  if (!stop.stopped) {
    return {
      id: sessionId,
      status: 'failed',
      reason: 'still-active',
      activity: stop.activity,
      detail: stop.activity.join(', '),
    }
  }
  await flushSession(ctx, sessionId)

  let files
  try {
    files = await deleteSessionDirectory(ctx, sessionId)
  } catch (error) {
    return {
      id: sessionId,
      status: 'failed',
      reason: 'log-delete-failed',
      detail: error instanceof Error ? error.message : String(error),
    }
  }
  if (files.refused === true) {
    return { id: sessionId, status: 'failed', reason: 'unexpected-layout', detail: files.detail }
  }

  const cacheRemoved = await deleteProjectionCache(ctx, sessionId)
  const registry = await deleteWorkspaceRecords(ctx, sessionId)
  if (ctx.get('sessions')?.get(sessionId) !== undefined) {
    // The Host keeps opened Sessions live for its whole process, and the Client
    // catalog lists live Sessions from memory. Tell the page this one is gone
    // so its row disappears now instead of surviving as an ungrouped ghost.
    try {
      ctx.emit('api-session/removed', sessionId)
    } catch (error) {
      console.warn(`[session-cleanup] removal broadcast failed for ${sessionId}:`, error)
    }
  }
  // Every deletion is recorded, live or cold: a page that already cached the
  // Session catalog removes the row from this ledger after a reload.
  deletedSessionIds.add(sessionId)
  await persistDeletedLedger()
  const result = {
    id: sessionId,
    status: 'deleted',
    logRemoved: files.removed,
    cacheRemoved,
    detachedFrom: registry.detachedFrom,
  }
  const warnings = [...stop.warnings, ...registry.warnings]
  if (warnings.length > 0) result.warnings = warnings
  return result
}

export function apply(ctx) {
  // Deleted-but-still-live Sessions: the Client fetches this ledger after a
  // reload so a ghost row cannot come back from the Host's in-memory catalog.
  const deletedRoute = {
    kind: 'exact',
    path: '/api/session-cleanup/deleted',
    handler: async (req, res) => {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' }, { allow: 'GET' })
        return
      }
      sendJson(res, 200, { ids: [...deletedSessionIds] })
    },
  }
  try {
    ctx.effect(() => ctx.webServer.register(deletedRoute), 'session-cleanup: deleted ledger route')
  } catch (error) {
    console.error('[session-cleanup] deleted ledger route registration failed:', error)
  }
  void (async () => {
    await reconcileDeletedLedger(ctx)
    await pruneDanglingArchived(ctx)
  })().catch((error) => {
    console.warn('[session-cleanup] startup reconciliation failed:', error)
  })

  const route = {
    kind: 'exact',
    path: ROUTE_PATH,
    handler: async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' }, { allow: 'POST' })
        return
      }
      if (!isSameOriginRequest(req)) {
        sendJson(res, 403, { ok: false, error: 'cross-site-request-rejected' })
        return
      }
      const body = await readJsonBody(req)
      if (body === null) {
        sendJson(res, 400, { ok: false, error: 'invalid-body' })
        return
      }
      const requested = Array.isArray(body.sessionIds)
        ? body.sessionIds
        : typeof body.sessionId === 'string'
          ? [body.sessionId]
          : null
      if (requested === null || requested.length === 0 || requested.length > MAX_IDS_PER_CALL) {
        sendJson(res, 400, { ok: false, error: 'invalid-session-ids' })
        return
      }
      const results = []
      for (const id of requested) results.push(await deleteSession(ctx, id))
      const ok = results.every((entry) => entry.status === 'deleted')
      for (const entry of results) {
        if (entry.status === 'deleted') console.info(`[session-cleanup] deleted session ${entry.id}`)
        else console.warn(`[session-cleanup] ${entry.status} session ${entry.id}: ${entry.reason ?? ''} ${entry.detail ?? ''}`)
      }
      sendJson(res, 200, { ok, results })
    },
  }
  try {
    ctx.effect(() => ctx.webServer.register(route), 'session-cleanup: delete route')
  } catch (error) {
    console.error('[session-cleanup] route registration failed:', error)
  }
}
