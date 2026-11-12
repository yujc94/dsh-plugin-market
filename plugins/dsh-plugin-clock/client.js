window.__ModuleLoader__.load({
  id: 'dsh-plugin-clock',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const pad = (value) => String(value).padStart(2, '0');

    /**
     * One line under the composer: local time, then local date. The component
     * renders numbers only, so it needs no localized prose; colors, type and
     * spacing inherit from the host theme so light and dark both follow.
     */
    function Clock() {
      const [now, setNow] = React.useState(() => new Date());

      React.useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(timer);
      }, []);

      const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

      return h(
        'div',
        {
          'data-dsh-plugin': 'clock',
          style: {
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '0.5em',
            padding: '0 0.5em',
            font: 'inherit',
            fontSize: '0.75em',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.4,
            opacity: 0.55,
            userSelect: 'none',
          },
        },
        h('time', { dateTime: now.toISOString() }, time),
        h('span', { 'aria-hidden': true }, '\u00b7'),
        h('span', null, date),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'clock',
          order: 20,
        }, Clock));
      },
    };
  },
});
