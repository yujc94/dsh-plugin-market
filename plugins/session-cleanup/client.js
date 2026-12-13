window.__ModuleLoader__.load({
  id: '@local/dsh-session-cleanup',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace owned by this plugin. */
    const NS = 'sessionCleanup'
    /** Host route registered by this bundle's Host half. */
    const ENDPOINT = '/api/session-cleanup/delete'
    const ICON_KEY = 'session-cleanup.trash'

    const zh = {
      'menu.delete': '删除会话…',
      'dialog.title': '删除会话',
      'dialog.body': '将永久删除「{title}」的会话日志、缓存记录和工作区条目；若它仍在运行，会先停止其当前任务。此操作无法撤销。',
      'dialog.cancel': '取消',
      'dialog.confirm': '永久删除',
      'dialog.deleting': '正在停止并删除…',
      'untitled': '未命名会话',
      'toast.deleted': '已删除会话「{title}」',
      'toast.openSession': '当前正在查看的会话不能删除，请先切换到其他会话。',
      'toast.stillActive': '无法停止该会话的运行（{kinds}），未删除任何内容，请稍后重试。',
      'toast.layout': '会话存储布局无法识别，未删除任何文件。',
      'toast.failed': '删除失败：{reason}',
      'toast.network': '无法连接 Host，删除未执行。',
      'unknown': '未知原因',
    }
    const en = {
      'menu.delete': 'Delete conversation…',
      'dialog.title': 'Delete conversation',
      'dialog.body': 'Permanently delete the logs, cached records, and workspace entry for “{title}”; running work is stopped first. This cannot be undone.',
      'dialog.cancel': 'Cancel',
      'dialog.confirm': 'Delete permanently',
      'dialog.deleting': 'Stopping and deleting…',
      'untitled': 'Untitled conversation',
      'toast.deleted': 'Deleted “{title}”',
      'toast.openSession': 'The conversation you are viewing cannot be deleted. Switch to another conversation first.',
      'toast.stillActive': 'Could not stop the running work ({kinds}); nothing was deleted. Try again shortly.',
      'toast.layout': 'The session storage layout was not recognized; no files were deleted.',
      'toast.failed': 'Delete failed: {reason}',
      'toast.network': 'Could not reach the Host; nothing was deleted.',
      'unknown': 'unknown reason',
    }

    /** Translate fallback for locale switches that have not re-rendered yet. */
    let translate = (key, params) => {
      const dict = /^zh/i.test(String(navigator.language || '')) ? zh : en
      return interpolate(dict[key] ?? key, params)
    }
    /** Show one operation result through the shared context-menu toast. */
    let notify = () => {}
    /** Client session face: local reference counts tell whether a conversation is open. */
    let sessionsService

    /**
     * Deleted ids live in a Host ledger: the Host keeps an opened Session live
     * for its whole process and keeps listing it from memory, so after a page
     * reload the Client catalog must be told again that these rows are gone.
     */
    const DELETED_ENDPOINT = '/api/session-cleanup/deleted'
    async function applyHostDeleted() {
      const service = sessionsService
      if (service === undefined || typeof service.handleSessionRemoved !== 'function') return
      let ids
      try {
        const response = await fetch(DELETED_ENDPOINT)
        if (!response.ok) return
        const payload = await response.json()
        ids = payload?.ids
      } catch {
        return
      }
      if (!Array.isArray(ids) || ids.length === 0) return
      const byId = service.list?.getSnapshot?.()?.byId
      if (byId === undefined) return
      removeFromCatalog(service, byId, ids)
    }

    function removeFromCatalog(service, byId, ids) {
      for (const id of ids) {
        if (typeof id !== 'string' || byId[id] === undefined) continue
        try {
          service.handleSessionRemoved(id)
        } catch {
          /* a future Client without this seam simply keeps the row */
        }
      }
    }

    function interpolate(text, params) {
      if (params === undefined || params === null) return text
      return text.replace(/\{(\w+)\}/g, (match, name) => {
        const value = params[name]
        return value === undefined ? match : String(value)
      })
    }

    //#region dialog store
    const listeners = new Set()
    let snapshot = { request: null, busy: false }
    function publish(next) {
      snapshot = next
      for (const listener of [...listeners]) listener()
    }
    function subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    function getSnapshot() {
      return snapshot
    }
    function openDialog(request) {
      publish({ request, busy: false })
    }
    function closeDialog() {
      if (snapshot.busy) return
      publish({ request: null, busy: false })
    }
    //#endregion

    const CSS = `
.dsh-session-cleanup-backdrop{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:16px;pointer-events:auto;background:color-mix(in srgb,var(--dsw-alias-bg-base) 62%,transparent);}
.dsh-session-cleanup-dialog{width:min(440px,100%);box-sizing:border-box;padding:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.6;}
.dsh-session-cleanup-title{margin:0 0 8px;font-size:15px;font-weight:600;}
.dsh-session-cleanup-body{margin:0;color:var(--dsw-alias-label-secondary);}
.dsh-session-cleanup-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:20px;}
.dsh-session-cleanup-button{appearance:none;font:inherit;height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;}
.dsh-session-cleanup-button:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);}
.dsh-session-cleanup-button:disabled{opacity:.55;cursor:default;}
.dsh-session-cleanup-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}
.dsh-session-cleanup-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,transparent);background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-base);}
.dsh-session-cleanup-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 88%,var(--dsw-alias-label-primary));}
`

    function TrashIcon() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 16,
          height: 16,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.25,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', { d: 'M2.5 4.25h11' }),
        h('path', { d: 'M6 4.25V2.9c0-.5.4-.9.9-.9h2.2c.5 0 .9.4.9.9v1.35' }),
        h('path', { d: 'M3.9 4.25l.8 9c.05.75.68 1.3 1.43 1.3h3.74c.75 0 1.38-.55 1.43-1.3l.8-9' }),
        h('path', { d: 'M6.6 6.9v5.1M9.4 6.9v5.1' }),
      )
    }

    async function deleteSession(sessionId) {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionIds: [sessionId] }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    }

    async function confirmDelete(t) {
      const request = snapshot.request
      if (request === null || snapshot.busy) return
      publish({ request, busy: true })
      let payload
      try {
        payload = await deleteSession(request.sessionId)
      } catch {
        publish({ request: null, busy: false })
        notify(t('toast.network'), false)
        return
      }
      const result = Array.isArray(payload?.results) ? payload.results[0] : undefined
      publish({ request: null, busy: false })
      if (result?.status === 'deleted') {
        // Drop the row from this page's catalog immediately, live or cold.
        try {
          sessionsService?.handleSessionRemoved?.(request.sessionId)
        } catch {
          /* the Host broadcast and the reload ledger remain */
        }
        notify(t('toast.deleted', { title: request.displayTitle || t('untitled') }), true)
        return
      }
      if (result?.status === 'refused' && result.reason === 'active') {
        notify(t('toast.active'), false)
        return
      }
      if (result?.status === 'failed' && result.reason === 'unexpected-layout') {
        notify(t('toast.layout'), false)
        return
      }
      if (result?.status === 'failed' && result.reason === 'still-active') {
        const kinds = Array.isArray(result.activity) && result.activity.length > 0
          ? result.activity.join(', ')
          : t('unknown')
        notify(t('toast.stillActive', { kinds }), false)
        return
      }
      const reason = result?.reason ?? payload?.error ?? t('unknown')
      notify(t('toast.failed', { reason }), false)
    }

    function DeleteDialog(props) {
      const state = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      const t = typeof props.t === 'function' ? props.t : translate
      const request = state.request
      const busy = state.busy
      React.useEffect(() => {
        if (request === null) return undefined
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          if (busy) return
          event.preventDefault()
          event.stopPropagation()
          closeDialog()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [request, busy])
      if (request === null) return null
      const title = request.displayTitle || t('untitled')
      return h(
        React.Fragment,
        null,
        h('style', null, CSS),
        h(
          'div',
          {
            className: 'dsh-session-cleanup-backdrop',
            onPointerDown: (event) => {
              if (event.target !== event.currentTarget) return
              if (busy) return
              closeDialog()
            },
          },
          h(
            'div',
            {
              className: 'dsh-session-cleanup-dialog',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-labelledby': 'dsh-session-cleanup-title',
              'aria-describedby': 'dsh-session-cleanup-body',
            },
            h('h2', { className: 'dsh-session-cleanup-title', id: 'dsh-session-cleanup-title' }, t('dialog.title')),
            h('p', { className: 'dsh-session-cleanup-body', id: 'dsh-session-cleanup-body' }, t('dialog.body', { title })),
            h(
              'div',
              { className: 'dsh-session-cleanup-footer' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-session-cleanup-button',
                  disabled: busy,
                  autoFocus: true,
                  onClick: closeDialog,
                },
                t('dialog.cancel'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-session-cleanup-button dsh-session-cleanup-danger',
                  disabled: busy,
                  onClick: () => {
                    void confirmDelete(t)
                  },
                },
                busy ? t('dialog.deleting') : t('dialog.confirm'),
              ),
            ),
          ),
        ),
      )
    }

    return {
      name: 'session-cleanup',
      inject: ['slots', 'locale', 'contextMenus'],
      apply(ctx) {
        translate = ctx.locale.bind(NS)
        notify = (text, success) => ctx.contextMenus.notify(text, success === true)
        sessionsService = ctx.get('sessions')
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-cleanup: dictionaries')
        ctx.effect(() => {
          const timers = [
            setTimeout(() => { void applyHostDeleted() }, 800),
            setTimeout(() => { void applyHostDeleted() }, 4000),
          ]
          const off = ctx.on('connection/reset', () => {
            setTimeout(() => { void applyHostDeleted() }, 400)
          })
          return () => {
            for (const timer of timers) clearTimeout(timer)
            off?.()
          }
        }, 'session-cleanup: reapply deleted sessions')
        ctx.effect(
          () =>
            ctx.slots.inject('contextMenu.icon', () =>
              ctx.slots.register({ name: 'contextMenu.icon', key: ICON_KEY }, TrashIcon),
            ),
          'session-cleanup: menu icon',
        )
        ctx.effect(
          () =>
            ctx.slots.inject('shell.overlay', () =>
              ctx.slots.register({ name: 'shell.overlay', id: 'session-cleanup.dialog', locale: NS }, DeleteDialog),
            ),
          'session-cleanup: dialog',
        )
        ctx.effect(
          () =>
            ctx.contextMenus.register({
              id: 'session-cleanup.delete',
              target: 'session',
              order: 700,
              resolve: (target) => [
                {
                  id: 'delete',
                  label: translate('menu.delete'),
                  icon: { key: ICON_KEY },
                  separatorBefore: true,
                  afterContent: true,
                  danger: true,
                  run: () => {
                    const sessionId = String(target.sessionId)
                    let open = 0
                    try {
                      open = sessionsService?.retainInfo(sessionId).getSnapshot().referenceCount ?? 0
                    } catch {
                      open = 0
                    }
                    if (open > 0) {
                      notify(translate('toast.openSession'), false)
                      return
                    }
                    openDialog({
                      sessionId,
                      displayTitle: typeof target.displayTitle === 'string' ? target.displayTitle : '',
                    })
                  },
                },
              ],
            }),
          'session-cleanup: session menu item',
        )
      },
    }
  },
})
