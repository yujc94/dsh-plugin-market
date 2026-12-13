window.__ModuleLoader__.load({
  id: '@local/dsh-side-chat',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'sideChat'
    const TAB_ID = '@local/dsh-side-chat'
    const KIND = 'sidechat'
    const ENDPOINT = '/api/side-chat/create'
    const RESOURCE_PREFIX = 'dsh-resource://sidechat/session/'
    const CONVERSATION_SLOT = 'sidebar.side-chat.conversation'
    const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}$/

    const zh = {
      'guide.title': '侧边聊天',
      'guide.description': '以隐藏参考接入当前会话，另开一段不打断主线的对话',
      'guide.creating': '正在创建侧边聊天…',
      'guide.error.generic': '无法创建侧边聊天：{reason}',
      'tab.title': '侧边聊天',
      'tab.loading': '正在载入侧边聊天…',
      'tab.error': '无法载入这段侧边聊天。',
      'shortcut.new': '新建侧边聊天',
      'shortcut.noSession': '请先打开一个会话',
      'unknown': '未知原因',
    }
    const en = {
      'guide.title': 'Side chat',
      'guide.description': 'Take a hidden reference to this chat and ask in a separate thread',
      'guide.creating': 'Starting side chat…',
      'guide.error.generic': 'Could not start a side chat: {reason}',
      'tab.title': 'Side chat',
      'tab.loading': 'Loading side chat…',
      'tab.error': 'This side chat could not be loaded.',
      'shortcut.new': 'Start a side chat',
      'shortcut.noSession': 'Open a chat first',
      'unknown': 'unknown reason',
    }

    const CSS = `
.dsh-side-chat-root{width:100%;min-width:0;height:100%;min-height:0;display:flex}
.dsh-side-chat-status{box-sizing:border-box;width:100%;height:100%;min-height:0;display:flex;align-items:center;justify-content:center;padding:24px;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px;text-align:center}
.dsh-side-chat-guide{position:relative;box-sizing:border-box;width:100%;min-height:56px;display:flex;align-items:center;gap:14px;padding:14px 20px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsl-guide-entry-radius,var(--dsw-radius-xl));background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);overflow:hidden}
.dsh-side-chat-guide-main{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:transparent;color:inherit;font:inherit;appearance:none;cursor:pointer}
.dsh-side-chat-guide-main:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsh-side-chat-guide-main:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dsh-side-chat-guide-main:disabled{cursor:wait}
.dsh-side-chat-guide-icon{position:relative;flex:none;width:26px;height:26px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);pointer-events:none}
.dsh-side-chat-guide-text{position:relative;display:flex;flex-direction:column;gap:3px;min-width:0;flex:1;pointer-events:none}
.dsh-side-chat-guide-title{font-size:14px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-side-chat-guide-description{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-side-chat-guide-description[data-error=true]{color:var(--dsw-alias-state-error-primary);white-space:normal}
`

    function SideChatGlyph({ size = 16 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('path', {
          d: 'M4 5.5h16v10H10l-4 3v-3H4z',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M8.5 9.5h7M8.5 12h5',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
        }),
      )
    }

    function waitForAbort(signal) {
      if (signal.aborted) return Promise.resolve()
      return new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve(), { once: true })
      })
    }

    function sideChatAddress(childSessionId, parentSessionId) {
      return `${RESOURCE_PREFIX}${encodeURIComponent(childSessionId)}?parent=${encodeURIComponent(parentSessionId)}`
    }

    function parseSideChatAddress(value) {
      let url
      try {
        url = new URL(value)
      } catch {
        return undefined
      }
      if (url.protocol !== 'dsh-resource:' || url.hostname.toLowerCase() !== 'sidechat') return undefined
      const parts = url.pathname.split('/').filter(Boolean)
      if (parts.length !== 2 || parts[0] !== 'session') return undefined
      const parentSessionId = url.searchParams.get('parent')
      if (parentSessionId === null || !SESSION_ID_PATTERN.test(parentSessionId)) return undefined
      let childSessionId
      try {
        childSessionId = decodeURIComponent(parts[1])
      } catch {
        return undefined
      }
      if (!SESSION_ID_PATTERN.test(childSessionId)) return undefined
      return { childSessionId, parentSessionId }
    }

    function sideChatResourceProvider(sessions) {
      return {
        protocol: 'sidechat',
        async *open(resourceAddress, { signal }) {
          const address = parseSideChatAddress(resourceAddress)
          if (address === undefined) throw new Error(`side-chat: invalid resource address "${resourceAddress}"`)
          if (signal.aborted) return
          const reference = sessions.retain(address.childSessionId, {
            source: 'sidebarChat',
            signal,
          })
          try {
            yield { ok: true, value: { ...address, reference } }
            await waitForAbort(signal)
          } finally {
            reference.release()
          }
        },
      }
    }

    class SideChatRequestError extends Error {
      constructor(message, code) {
        super(message)
        this.name = 'SideChatRequestError'
        this.code = code
      }
    }

    async function requestSideChat(parentSessionId) {
      let response
      try {
        response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ parentSessionId }),
        })
      } catch (error) {
        throw new SideChatRequestError(error instanceof Error ? error.message : String(error), 'network')
      }
      let payload
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || payload?.ok !== true || typeof payload.sessionId !== 'string') {
        throw new SideChatRequestError(
          payload?.error ?? `HTTP ${response.status}`,
          typeof payload?.code === 'string' ? payload.code : `http-${response.status}`,
        )
      }
      return payload.sessionId
    }

    function FixedChatConversationView(props) {
      return props.renderSlot('conversation.session', { view: 'chat' })
    }

    /**
     * Render the shared Conversation content for the child Session. A side chat
     * is deliberately a normal active conversation from the first frame: the
     * blank Hero would ask for a Workspace even though the child already has the
     * parent's cwd, and the Session has no Workspace membership to select from.
     * The slot wrapper supplies the child's standard Session props, so this
     * panel reads the side chat rather than the main conversation hosting it.
     */
    function SideChatConversation({ renderFactorySlot }) {
      return renderFactorySlot(
        'conversation.content',
        {
          variant: 'embedded',
          phase: 'active',
          hero: false,
        },
        { slots: { views: FixedChatConversationView } },
      )
    }

    /** The right-Sidebar tab body: bind one retained child Session around its Conversation. */
    function SideChatTab({ useResource, useTabInfo, SessionProvider, renderSlot, t }) {
      const { tab } = useTabInfo()
      const resource = useResource(tab.contentId)
      if (resource.value === undefined) {
        return h('div', { className: 'dsh-side-chat-status', role: 'status' }, t('tab.loading'))
      }
      return h(
        'div',
        { className: 'dsh-side-chat-root', 'data-side-chat': '' },
        h(
          SessionProvider,
          { session: resource.value.reference },
          renderSlot(CONVERSATION_SLOT, {}),
        ),
      )
    }

    function SideChatGuide({ title, description, kind, sessionId, useTabInfo, startSideChat, t }) {
      const { tab } = useTabInfo()
      const [state, setState] = React.useState({ phase: 'idle' })
      const creating = state.phase === 'creating'
      const error = state.phase === 'error'
        ? t('guide.error.generic', { reason: state.message || t('unknown') })
        : null
      const detail = creating ? t('guide.creating') : error ?? description
      const onClick = () => {
        if (creating) return
        setState({ phase: 'creating' })
        startSideChat(sessionId, tab).then(
          () => setState({ phase: 'idle' }),
          (failure) => {
            setState({
              phase: 'error',
              code: failure?.code,
              message: failure?.message,
            })
          },
        )
      }
      return h(
        'div',
        {
          className: 'dsh-side-chat-guide',
          'data-sidebar-right-guide-entry': kind,
        },
        h('button', {
          type: 'button',
          className: 'dsh-side-chat-guide-main',
          'aria-label': description === undefined ? title : `${title} ${description}`,
          'aria-busy': creating ? 'true' : undefined,
          disabled: creating,
          onClick,
        }),
        h(
          'span',
          { className: 'dsh-side-chat-guide-icon', 'aria-hidden': true },
          h(SideChatGlyph, { size: 26 }),
        ),
        h(
          'span',
          { className: 'dsh-side-chat-guide-text' },
          h('span', { className: 'dsh-side-chat-guide-title' }, title),
          detail === undefined
            ? null
            : h(
              'span',
              {
                className: 'dsh-side-chat-guide-description',
                'data-error': error === null ? undefined : 'true',
              },
              detail,
            ),
        ),
      )
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS)

      ctx.effect(() => ctx.locale.register(NS, {
        zh,
        en,
        ja: en,
        es: en,
        fr: en,
        de: en,
        ru: en,
        pt: en,
      }), 'side-chat: dictionaries')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.pluginCss = TAB_ID
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'side-chat: styles')

      /*
       * A side chat is intentionally outside every Workspace, so the browser
       * puts it in the Ungrouped bucket. Keep it out of that tree as well: the
       * tab is the only entry point, and an Ungrouped section containing only
       * side chats disappears with its rows. This is presentational only; the
       * Session and its cwd remain intact.
       */
      const hiddenSideChats = new Set()
      let workspaceHideStyle
      const syncWorkspaceHideStyle = () => {
        if (workspaceHideStyle === undefined) return
        const ids = [...hiddenSideChats].filter((id) => SESSION_ID_PATTERN.test(id))
        if (ids.length === 0) {
          workspaceHideStyle.textContent = ''
          return
        }
        const rows = ids.map((id) => `[data-row-key="session:${id}"]`).join(',')
        const ungrouped = `div:has(> [data-row-key="workspace:"]):not(:has(> [data-row-key^="session:"]:not(${rows})))`
        workspaceHideStyle.textContent = `${rows}{display:none!important}\n${ungrouped}{display:none!important}`
      }
      ctx.effect(() => {
        workspaceHideStyle = document.createElement('style')
        workspaceHideStyle.dataset.pluginCss = `${TAB_ID}:workspace-hide`
        document.head.appendChild(workspaceHideStyle)
        syncWorkspaceHideStyle()
        return () => {
          workspaceHideStyle?.remove()
          workspaceHideStyle = undefined
        }
      }, 'side-chat: workspace row hiding')

      const rememberHiddenSideChat = (sessionId) => {
        if (!SESSION_ID_PATTERN.test(sessionId)) return
        hiddenSideChats.add(sessionId)
        syncWorkspaceHideStyle()
      }

      const loadHiddenSideChats = async () => {
        try {
          const response = await fetch('/api/side-chat/list', {
            method: 'GET',
            headers: { accept: 'application/json' },
          })
          if (!response.ok) return
          const payload = await response.json()
          if (!Array.isArray(payload?.sessionIds)) return
          for (const id of payload.sessionIds) {
            if (typeof id === 'string' && SESSION_ID_PATTERN.test(id)) hiddenSideChats.add(id)
          }
          syncWorkspaceHideStyle()
        } catch (error) {
          console.warn('[side-chat] could not read the side-chat id list:', error)
        }
      }
      loadHiddenSideChats()

      const createAndOpen = async (parentSessionId, guideTab) => {
        const childSessionId = await requestSideChat(parentSessionId)
        rememberHiddenSideChat(childSessionId)
        const address = sideChatAddress(childSessionId, parentSessionId)
        ctx.sidebarRight.openResource(address, { kind: KIND, preferNewPane: false })
        /*
         * Open before closing: a guide tab may be the sole docked tab, where a
         * direct close is refused. Once the side chat is beside it, closing the
         * guide is an ordinary tab close and leaves the Sidebar expanded.
         */
        if (guideTab !== undefined && typeof guideTab.id === 'string' && guideTab.id !== '') {
          try {
            ctx.sidebarRight.close(guideTab.id)
          } catch (error) {
            console.warn('[side-chat] could not close the guide tab:', error)
          }
        }
        return childSessionId
      }

      ctx.inject(['resources', 'sidebarRightTabs'], (scope) => {
        scope.effect(() => scope.resources.register(sideChatResourceProvider(ctx.sessions)), 'side-chat: resources')

        scope.effect(() => scope.sidebarRightTabs.register({
          id: TAB_ID,
          kind: KIND,
          patterns: [`${RESOURCE_PREFIX}**`],
          priority: 'extension',
          canOpen: (address) => parseSideChatAddress(address) !== undefined,
          title: () => t('tab.title'),
          guide: [{
            id: 'new',
            order: 15,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: SideChatGlyph,
          }],
        }), 'side-chat: tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
          children: {
            [CONVERSATION_SLOT]: { kind: 'single', scope: 'session' },
          },
        }, SideChatTab)), 'side-chat: tab body')

        ctx.effect(() => ctx.slots.inject(CONVERSATION_SLOT, () => ctx.slots.register({
          name: CONVERSATION_SLOT,
          locale: NS,
        }, SideChatConversation)), 'side-chat: conversation')

        ctx.effect(() => ctx.slots.inject('sidebar.right.tab.guide.entry', () => ctx.slots.register({
          name: 'sidebar.right.tab.guide.entry',
          key: TAB_ID,
          locale: NS,
          inject: () => ({ startSideChat: createAndOpen }),
        }, SideChatGuide)), 'side-chat: guide card')
      })

      ctx.inject(['shortcuts'], (scope) => {
        const current = () => Object.values(ctx.sessions.list.getSnapshot().byId)
          .find((row) => (row.retainedBy?.mainView ?? 0) > 0)
        scope.effect(() => scope.shortcuts.register({
          id: 'sidechat.new',
          label: () => t('shortcut.new'),
          aliases: ['side chat', 'side conversation', '侧边聊天'],
          defaults: {
            'desktop:macos': { code: 'KeyS', modifiers: ['primary', 'alt'] },
            'desktop:windows': { code: 'KeyS', modifiers: ['primary', 'alt'] },
            'desktop:linux': { code: 'KeyS', modifiers: ['primary', 'alt'] },
            'web:macos': { code: 'KeyS', modifiers: ['primary', 'alt'] },
            'web:windows': { code: 'KeyS', modifiers: ['primary', 'alt'] },
          },
          regions: ['page', 'editable'],
          modals: ['sidebar'],
          resolve: () => {
            const target = current()
            if (target === undefined) {
              return { status: 'blocked', reason: t('shortcut.noSession') }
            }
            return {
              status: 'handled',
              run: () => {
                createAndOpen(target.id).catch((error) => {
                  console.warn('[side-chat] shortcut could not start a side chat:', error)
                })
              },
            }
          },
        }), 'side-chat: shortcut')
      })
    }

    return {
      inject: ['sessions', 'slots', 'locale', 'sidebarRight'],
      apply,
    }
  },
})
