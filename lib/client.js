// Browser half of dsh-model-browser — a brand-collapsible, searchable model
// picker that replaces the built-in composer model seat.
//
// How it works:
//   - The built-in plugin (`dsh-client-ui-model-selection`) already registers a
//     public `modelDirectories` service and a "conversation.input.model" single
//     slot at priority 0.
//   - We re-register that same single slot at priority -1. The slot core elects
//     the lowest priority as the render winner, so our component shadows the
//     built-in one without touching its code.
//   - Our `inject` reuses the exact same face the built-in seat used:
//     `models.directoryFor(sessionId)` -> `{ available, directory (store),
//     load, select }`, so selection still flows through the shared directory.

window.__ModuleLoader__.load({ id: 'dsh-model-browser', factory: (require) => {
  var module = { exports: {} }; var exports = module.exports;

  const React = require('react');
  const h = React.createElement;
  const { useSyncExternalStore, useState, useRef, useEffect, useMemo, useId } = React;
  const P = require('@deepseek-ai/dsh-client-ui-primitives');

  // ---- locale --------------------------------------------------------------
  const LOCALE = String(typeof navigator !== 'undefined' ? (navigator.language || navigator.userLanguage || '') : '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  const STR = {
    zh: {
      'trigger.fallback': '选择模型',
      'trigger.effort.default': 'Default',
      'menu.model': '模型',
      'menu.effort': '推理等级',
      'menu.aria': '模型与推理等级',
      'search.placeholder': '搜索模型 / 品牌…',
      'search.clear': '清除搜索',
      'status.loading': '正在刷新模型列表…',
      'empty.models': '没有可用的模型。',
      'empty.noMatch': '没有匹配的模型。',
      'empty.efforts': '当前模型未提供推理等级。',
      'error.action': '模型操作失败：{message}',
      'retry': '重新加载',
      'warning.groupLoad': '{name} 加载失败：{message}',
      'count.models': '{n} 个',
      'count.matches': '{n} 个匹配'
    },
    en: {
      'trigger.fallback': 'Select model',
      'trigger.effort.default': 'Default',
      'menu.model': 'Model',
      'menu.effort': 'Effort',
      'menu.aria': 'Model and reasoning effort',
      'search.placeholder': 'Search models / brands…',
      'search.clear': 'Clear search',
      'status.loading': 'Refreshing model list…',
      'empty.models': 'No models available.',
      'empty.noMatch': 'No matching models.',
      'empty.efforts': 'This model provides no reasoning effort levels.',
      'error.action': 'Model operation failed: {message}',
      'retry': 'Reload',
      'warning.groupLoad': '{name} failed to load: {message}',
      'count.models': '{n}',
      'count.matches': '{n} matches'
    }
  };
  const t = (key, vars) => {
    let s = (STR[LOCALE] && STR[LOCALE][key]) || STR.en[key] || key;
    if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  };

  // ---- icons ---------------------------------------------------------------
  const IconChevronDown = P.IconChevronDownOutline14 || function () { return h('span', null, '\u25be'); };
  const IconChevronRight = P.IconChevronRightOutline14 || function () { return h('span', null, '\u203a'); };
  const IconCheck = P.IconCheckOutline16 || function () { return h('span', null, '\u2713'); };
  const IconSearch = P.IconSearchOutline16 || null;
  const IconClose = P.IconCloseOutline16 || function () { return h('span', null, '\u00d7'); };

  // ---- search --------------------------------------------------------------
  function matches(q, group, model) {
    return (model.name || '').toLowerCase().includes(q) ||
      (model.id || '').toLowerCase().includes(q) ||
      (model.description || '').toLowerCase().includes(q) ||
      (group.name || '').toLowerCase().includes(q);
  }

  // ---- component -----------------------------------------------------------
  function ModelBrowser({ locked, available, directory, load, select }) {
    const state = useSyncExternalStore((fn) => directory.subscribe(fn), () => directory.getSnapshot());
    const [open, setOpen] = useState(false);
    const [pane, setPane] = useState('root');
    const [collapsed, setCollapsed] = useState(() => new Set());
    const [query, setQuery] = useState('');
    const lastActionRef = useRef('load');
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const id = useId();

    // Flatten the directory into choice rows (mirrors the built-in seat).
    const choices = useMemo(() => state.groups.flatMap((group) => group.models.map((model) => ({
      group,
      model,
      selection: {
        provider: group.id,
        model: model.id,
        ...(model.reasoning?.defaultEffort === undefined ? {} : { reasoningEffort: model.reasoning.defaultEffort })
      }
    }))), [state.groups]);

    const currentChoice = choices[state.current === null ? -1 : choices.findIndex((c) => c.selection.provider === state.current?.provider && c.selection.model === state.current.model)];
    const reasoning = currentChoice?.model.reasoning;
    const effectiveEffort = state.current?.reasoningEffort ?? reasoning?.defaultEffort;
    const effortLabel = reasoning === undefined ? undefined : effectiveEffort === undefined ? t('trigger.effort.default') : (reasoning.efforts.find((level) => level.id === effectiveEffort)?.name ?? effectiveEffort);
    const effortChoices = useMemo(() => reasoning === undefined ? [] : [
      ...(reasoning.defaultEffort === undefined ? [{ key: 'provider-default', effort: undefined, label: t('trigger.effort.default') }] : []),
      ...reasoning.efforts.map((effort) => ({
        key: 'effort:' + effort.id,
        effort: effort.id,
        label: effort.name,
        ...(effort.description === undefined ? {} : { description: effort.description })
      }))
    ], [reasoning]);

    const busy = state.status === 'selecting';
    const q = query.trim().toLowerCase();

    const filteredGroups = useMemo(() => {
      if (!q) return state.groups;
      return state.groups
        .map((group) => ({ ...group, models: group.models.filter((model) => matches(q, group, model)) }))
        .filter((group) => group.models.length > 0);
    }, [q, state.groups]);

    const reload = () => { lastActionRef.current = 'load'; load(); };

    useEffect(() => {
      if (available) { lastActionRef.current = 'load'; load(); }
    }, [available, load]);

    useEffect(() => {
      if (!open) return;
      const onDown = (event) => { if (!rootRef.current?.contains(event.target)) close(); };
      document.addEventListener('mousedown', onDown);
      return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    if (!available) return null;

    const show = () => { setPane('root'); setOpen(true); reload(); };
    const close = () => { setOpen(false); setPane('root'); setQuery(''); };

    const openModelPane = () => {
      const selectedProvider = state.current?.provider;
      setCollapsed(new Set(state.groups.filter((group) => group.id !== selectedProvider).map((group) => group.id)));
      setQuery('');
      setPane('model');
    };

    const toggleGroup = (groupId) => {
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(groupId)) next.delete(groupId);
        else next.add(groupId);
        return next;
      });
    };

    const choose = (selection) => {
      if (state.current?.provider === selection.provider && state.current.model === selection.model) { close(); return; }
      lastActionRef.current = 'select';
      select(selection).then((ok) => { if (ok) close(); });
    };

    const chooseEffort = (effort) => {
      if (state.current === null) return;
      if (effectiveEffort === effort) { close(); return; }
      const selection = {
        provider: state.current.provider,
        model: state.current.model,
        ...(effort === undefined ? {} : { reasoningEffort: effort })
      };
      lastActionRef.current = 'select';
      select(selection).then((ok) => { if (ok) close(); });
    };

    const onRootKeyDown = (event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        if (pane !== 'root') setPane('root');
        else close();
      }
    };

    const modelLabel = currentChoice?.model.name ?? t('trigger.fallback');
    const triggerLabel = effortLabel === undefined ? modelLabel : modelLabel + ' \u00b7 ' + effortLabel;

    // ---- render pieces -----------------------------------------------------

    const renderError = () => state.error !== null
      ? h('div', { className: 'dshmb-error' },
          h('span', null, t('error.action', { message: state.error })),
          h('button', { type: 'button', className: 'dshmb-retry', onClick: reload }, t('retry')))
      : null;

    const renderFailures = () => state.failures.map((failure) =>
      h('div', { key: failure.id, className: 'dshmb-warning' },
        h('span', null, t('warning.groupLoad', { name: failure.name, message: failure.message })),
        h('button', { type: 'button', className: 'dshmb-retry', onClick: reload }, t('retry'))));

    const renderSearch = () => h('div', { className: 'dshmb-search' },
      IconSearch ? h('span', { className: 'dshmb-search-icon' }, h(IconSearch, { size: 16 })) : null,
      h('input', {
        className: 'dshmb-search-input',
        type: 'text',
        value: query,
        placeholder: t('search.placeholder'),
        autoFocus: true,
        'aria-label': t('search.placeholder'),
        onChange: (event) => setQuery(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); if (query) setQuery(''); } }
      }),
      query ? h('button', { type: 'button', className: 'dshmb-search-clear', onClick: () => setQuery(''), 'aria-label': t('search.clear') }, h(IconClose, { size: 14 })) : null);

    const renderModelOption = (group, model) => {
      const selected = state.current?.provider === group.id && state.current.model === model.id;
      return h('button', {
        key: model.id,
        type: 'button',
        role: 'menuitemradio',
        'aria-checked': selected,
        className: 'dshmb-option' + (selected ? ' dshmb-option-selected' : ''),
        title: model.name,
        disabled: busy,
        onClick: () => choose({ provider: group.id, model: model.id })
      },
        h('span', { className: 'dshmb-option-copy' },
          h('span', { className: 'dshmb-model-name' }, model.name),
          model.description !== undefined ? h('span', { className: 'dshmb-description' }, model.description) : null),
        h('span', { className: 'dshmb-check' }, selected ? h(IconCheck, null) : null));
    };

    const renderModelPane = () => {
      const listGroups = q ? filteredGroups : state.groups;
      const allExpanded = !!q;
      return h(React.Fragment, null,
        renderSearch(),
        state.status === 'loading' ? h('div', { className: 'dshmb-status' }, t('status.loading')) : null,
        renderError(),
        renderFailures(),
        h('div', { className: 'dshmb-groups' },
          listGroups.length === 0 && state.status === 'ready'
            ? h('div', { className: 'dshmb-empty' }, q ? t('empty.noMatch') : t('empty.models'))
            : null,
          listGroups.map((group) => {
            const isCollapsed = allExpanded ? false : collapsed.has(group.id);
            return h('section', { key: group.id, role: 'group', className: 'dshmb-group' },
              h('button', {
                type: 'button',
                className: 'dshmb-group-header',
                'aria-expanded': !isCollapsed,
                onClick: () => toggleGroup(group.id)
              },
                h(IconChevronDown, { className: 'dshmb-group-chevron' + (isCollapsed ? ' dshmb-group-chevron-collapsed' : '') }),
                h('span', { className: 'dshmb-group-title' }, group.name),
                h('span', { className: 'dshmb-group-count' }, t(q ? 'count.matches' : 'count.models', { n: group.models.length }))),
              !isCollapsed ? group.models.map((model) => renderModelOption(group, model)) : null);
          })));
    };

    const renderEffortPane = () => h(React.Fragment, null,
      renderError(),
      effortChoices.length === 0
        ? h('div', { className: 'dshmb-empty' }, t('empty.efforts'))
        : effortChoices.map((level) => {
            const sel = effectiveEffort === level.effort;
            return h('button', {
              key: level.key,
              type: 'button',
              role: 'menuitemradio',
              'aria-checked': sel,
              className: 'dshmb-option' + (sel ? ' dshmb-option-selected' : ''),
              disabled: busy,
              onClick: () => chooseEffort(level.effort)
            },
              h('span', { className: 'dshmb-option-copy' },
                h('span', { className: 'dshmb-model-name' }, level.label),
                level.description !== undefined ? h('span', { className: 'dshmb-description' }, level.description) : null),
              h('span', { className: 'dshmb-check' }, sel ? h(IconCheck, null) : null));
          }));

    const renderRootPane = () => h(React.Fragment, null,
      h('button', { type: 'button', role: 'menuitem', className: 'dshmb-cell', onClick: openModelPane },
        h('span', { className: 'dshmb-cell-label' }, t('menu.model')),
        h('span', { className: 'dshmb-cell-value' }, modelLabel),
        h(IconChevronRight, { className: 'dshmb-cell-chevron' })),
      reasoning !== undefined
        ? h('button', { type: 'button', role: 'menuitem', className: 'dshmb-cell', onClick: () => setPane('effort') },
            h('span', { className: 'dshmb-cell-label' }, t('menu.effort')),
            h('span', { className: 'dshmb-cell-value' }, effortLabel),
            h(IconChevronRight, { className: 'dshmb-cell-chevron' }))
        : null);

    return h('div', { ref: rootRef, className: 'dshmb-root', onKeyDown: onRootKeyDown },
      h('button', {
        ref: triggerRef,
        type: 'button',
        className: 'dshmb-trigger',
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? id + '-menu' : undefined,
        title: triggerLabel,
        disabled: locked,
        onClick: () => { if (open) close(); else show(); }
      },
        h('span', { className: 'dshmb-trigger-label' }, modelLabel),
        effortLabel !== undefined ? h('span', { className: 'dshmb-trigger-effort' }, effortLabel) : null,
        h(IconChevronDown, { className: 'dshmb-chevron' + (open ? ' dshmb-chevron-open' : '') })),
      open
        ? h('div', { id: id + '-menu', className: 'dshmb-menu', role: 'menu', 'aria-label': t('menu.aria'), 'aria-busy': state.status === 'loading' || busy },
            pane === 'root' ? renderRootPane() : null,
            pane === 'model' ? renderModelPane() : null,
            pane === 'effort' ? renderEffortPane() : null)
        : null);
  }

  // ---- styles --------------------------------------------------------------
  const CSS = [
    '.dshmb-root{min-width:0;position:relative}',
    '.dshmb-trigger{min-width:0;max-width:220px;height:28px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;border-radius:24px;outline:none;align-items:center;gap:4px;padding:0 4px 0 8px;font-size:13px;font-weight:500;line-height:20px;display:flex}',
    '.dshmb-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
    '.dshmb-trigger:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-l3)}',
    '.dshmb-trigger:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}',
    '.dshmb-trigger-label{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}',
    '.dshmb-trigger-effort{color:var(--dsw-alias-label-caption);flex:none}',
    '.dshmb-chevron{color:var(--dsw-alias-label-caption);flex:none;transition:transform .12s}',
    '.dshmb-chevron-open{transform:rotate(180deg)}',
    '.dshmb-menu{z-index:20;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-specific-menu);width:min(300px,100vw - 32px);max-height:min(440px,100vh - 96px);box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-primary);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);border-radius:12px;flex-direction:column;padding:4px;display:flex;position:absolute;bottom:calc(100% + 8px);right:0;overflow:hidden}',
    '.dshmb-status,.dshmb-empty{color:var(--dsw-alias-label-tertiary);padding:10px;font-size:13px;line-height:20px}',
    '.dshmb-error,.dshmb-warning{background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary);border-radius:8px;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:4px;padding:7px 8px;font-size:12px;line-height:18px;display:flex}',
    '.dshmb-warning{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-state-warn-label)}',
    '.dshmb-retry{color:inherit;font:inherit;cursor:pointer;background:0 0;border:none;flex:none;padding:0;font-weight:600}',
    '.dshmb-search{display:flex;align-items:center;gap:6px;flex:none;margin:2px 2px 4px;padding:0 8px;height:30px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1,transparent)}',
    '.dshmb-search:focus-within{border-color:var(--dsw-alias-border-l3)}',
    '.dshmb-search-icon{color:var(--dsw-alias-label-caption);display:inline-flex;flex:none}',
    '.dshmb-search-input{flex:1;min-width:0;border:none;outline:none;background:0 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-family:inherit}',
    '.dshmb-search-input::placeholder{color:var(--dsw-alias-label-tertiary)}',
    '.dshmb-search-clear{display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;padding:0;border:none;border-radius:50%;background:0 0;color:var(--dsw-alias-label-caption);cursor:pointer}',
    '.dshmb-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
    '.dshmb-groups{min-height:0;overflow-y:auto}',
    '.dshmb-group + .dshmb-group{margin-top:2px}',
    '.dshmb-group-header{z-index:1;width:100%;color:var(--dsw-alias-label-tertiary);text-align:left;cursor:pointer;background:var(--dsw-specific-menu);border:none;border-radius:8px;outline:none;align-items:center;gap:6px;padding:5px 6px 3px;font-size:12px;font-weight:600;line-height:18px;display:flex;position:sticky;top:0}',
    '.dshmb-group-header:hover{background:var(--dsw-alias-interactive-bg-hover)}',
    '.dshmb-group-header:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-l3)}',
    '.dshmb-group-chevron{color:var(--dsw-alias-label-caption);flex:none;transition:transform .12s}',
    '.dshmb-group-chevron-collapsed{transform:rotate(-90deg)}',
    '.dshmb-group-title{text-overflow:ellipsis;white-space:nowrap;flex:auto;min-width:0;overflow:hidden}',
    '.dshmb-group-count{color:var(--dsw-alias-label-caption);flex:none;font-weight:500}',
    '.dshmb-option{width:100%;min-height:38px;color:inherit;text-align:left;cursor:pointer;background:0 0;border:none;border-radius:10px;outline:none;align-items:center;gap:8px;padding:6px 8px;display:flex}',
    '.dshmb-option:hover:not(:disabled),.dshmb-option:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}',
    '.dshmb-option:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}',
    '.dshmb-option-copy{flex-direction:column;flex:1;min-width:0;display:flex}',
    '.dshmb-model-name{color:inherit;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:500;line-height:20px;overflow:hidden}',
    '.dshmb-description{color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}',
    '.dshmb-check{color:var(--dsw-alias-label-primary);flex:0 0 18px;place-items:center;display:grid}',
    '.dshmb-cell{width:100%;height:40px;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;background:0 0;border:none;border-radius:10px;align-items:center;gap:8px;padding:0 10px;font-size:14px;line-height:22px;display:flex}',
    '.dshmb-cell:hover{background:var(--dsw-alias-interactive-bg-hover)}',
    '.dshmb-cell-label{text-overflow:ellipsis;white-space:nowrap;flex:auto;min-width:0;overflow:hidden}',
    '.dshmb-cell-value{text-overflow:ellipsis;white-space:nowrap;min-width:0;color:var(--dsw-alias-label-tertiary);flex:0 auto;overflow:hidden}',
    '.dshmb-cell-chevron{color:var(--dsw-alias-label-tertiary);flex:none}'
  ].join('\n');

  // ---- plugin body ---------------------------------------------------------
  function apply(ctx) {
    const slots = ctx.get('slots');
    if (!slots) return;
    const models = ctx.get('modelDirectories');
    const sessions = ctx.get('sessions');

    ctx.effect(() => {
      const styleId = 'dshmb-style';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = CSS;
        document.head.appendChild(style);
      }
      return () => { const el = document.getElementById(styleId); if (el) el.remove(); };
    }, 'dshmb-style');

    // If the built-in model-selection plugin is missing/disabled, there is no
    // directory service to drive selection — leave the original UI alone.
    if (!models || !sessions) return;

    slots.inject('conversation.input.model', () => slots.register({
      name: 'conversation.input.model',
      priority: -1,
      inject: (sessionId) => {
        const directory = models.directoryFor(sessionId);
        const available = sessions.subagentAddress(sessionId) === undefined;
        return {
          available,
          directory: directory.store,
          load: () => { if (available) directory.load().catch(() => {}); },
          select: (selection) => available ? directory.select(selection).then(() => true, () => false) : Promise.resolve(false)
        };
      }
    }, ModelBrowser));
  }

  module.exports = { apply, inject: ['slots', 'sessions'] };
  return module.exports;
}});
