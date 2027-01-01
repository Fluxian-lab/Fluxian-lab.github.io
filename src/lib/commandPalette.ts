import { mountOnPage } from './pageLifecycle';

type SearchItem = {
  lang: string;
  title: string;
  href: string;
  kind: string;
  description: string;
  keywords?: string;
  action?: () => void;
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();
const key = (item: SearchItem) => item.href.replace(/\/$/, '') || item.title;

function prepare(item: SearchItem) {
  return {
    item,
    title: normalize(item.title),
    detail: normalize(item.description),
    meta: normalize([item.kind, item.href, item.description, item.keywords].join(' ')),
  };
}
type Indexed = ReturnType<typeof prepare>;
function rank({ title, meta }: Indexed, tokens: string[], query: string) {
  let score = title === query ? 1000 : 0;
  for (const token of tokens) {
    if (title.startsWith(token)) score += 12;
    else if (title.includes(token)) score += 8;
    else if (meta.includes(token)) score += 1;
    else return 0;
  }
  return score;
}

// Build the highlights from text nodes so punctuation and user queries stay literal.
function highlight(node: HTMLElement, value: string, tokens: string[]) {
  const source = value.toLowerCase();
  if (!tokens.length || source.length !== value.length) {
    node.textContent = value;
    return;
  }
  let cursor = 0;
  while (cursor < source.length) {
    let at = -1;
    let length = 0;
    for (const word of tokens) {
      const offset = source.indexOf(word, cursor);
      if (offset < 0 || (at !== -1 && (offset > at || (offset === at && word.length <= length)))) continue;
      at = offset;
      length = word.length;
    }
    if (at < 0) break;
    const mark = document.createElement('mark');
    mark.textContent = value.slice(at, at + length);
    node.append(value.slice(cursor, at), mark);
    cursor = at + length;
  }
  node.append(value.slice(cursor));
}

mountOnPage((signal) => {
  const dialog = document.querySelector<HTMLDialogElement>('#fluxian-command');
  if (dialog) initializePalette(dialog, signal);
});

function initializePalette(panel: HTMLDialogElement, signal: AbortSignal) {
  const input = panel.querySelector<HTMLInputElement>('input');
  const results = panel.querySelector<HTMLElement>('.command-results');
  const status = panel.querySelector<HTMLElement>('.command-status');
  const clear = panel.querySelector<HTMLButtonElement>('[data-command-clear]');
  const retry = panel.querySelector<HTMLButtonElement>('[data-command-retry]');
  if (!input || !results || !status || !clear || !retry) return;
  const lang = panel.dataset.lang ?? 'zh';
  const zh = lang === 'zh';
  const prefix = zh ? '' : '/en';
  const quick: SearchItem[] = [
    {
      lang,
      title: zh ? '复习资料库' : 'Study archive',
      href: prefix + '/resources/',
      kind: zh ? '资源' : 'Resource',
      description: zh ? '随讲随练、PDF 预览与下载' : 'Guided practice, PDF preview and download',
    },
    {
      lang,
      title: zh ? '科研与工程作品集' : 'Research & Engineering Portfolio',
      href: prefix + '/projects',
      kind: zh ? '作品' : 'Project',
      description: zh ? '化学、工程与软件' : 'Chemistry, engineering and software',
    },
    {
      lang,
      title: zh ? '实验室 · 浮阀精馏塔' : 'Labs · Valve tray distillation',
      href: '/labs/distillation/',
      kind: zh ? '资源' : 'Resource',
      description: zh ? '三维交互与精馏计算' : '3D model and calculations in Chinese',
    },
    {
      lang,
      title: 'FLUXIAN-LAB',
      href: prefix + '/',
      kind: zh ? '首页' : 'Home',
      description: zh ? '浔川 · 主站' : 'Home',
    },
    {
      lang,
      title: zh ? '切换明暗主题' : 'Toggle color theme',
      href: '',
      kind: zh ? '操作' : 'Command',
      description: zh ? '黑金与冰蓝' : 'Dark and light',
      keywords: 'theme dark light 深色 浅色',
      action: () => document.querySelector<HTMLButtonElement>('[data-theme-toggle], #themeToggle')?.click(),
    },
  ];
  const pageNames: Record<string, string> = {
    '/profile': zh ? '个人信息' : 'Profile',
    '/resume-onepage': zh ? '单页简历' : 'One-page résumé',
    '/resume-academic': zh ? '学术简历' : 'Academic CV',
    '/resume-career': zh ? '求职简历' : 'Career résumé',
    '/materials': zh ? '证书与项目材料' : 'Certificates and project materials',
    '/topics': zh ? '按学科浏览' : 'Browse by subject',
  };
  const shortcuts = quick.map(prepare);
  const catalog = new Map(shortcuts.map((entry) => [key(entry.item), entry]));
  let loading: Promise<void> | undefined;
  let failed = false;
  let loaded = false;
  let composing = false;
  let selected = 0;
  let navigated = false;
  let nodes: HTMLElement[] = [];
  let trigger: HTMLElement | null = null;

  const select = (index: number, scroll = false) => {
    const previous = nodes[selected];
    previous?.removeAttribute('data-selected');
    previous?.setAttribute('aria-selected', 'false');
    selected = index;
    const node = nodes[index];
    if (node) {
      node.setAttribute('data-selected', '');
      node.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', node.id);
      if (scroll) node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else input.removeAttribute('aria-activedescendant');
  };

  const render = (preserve = false) => {
    if (signal.aborted || composing || !panel.open) return;
    const query = normalize(input.value);
    const tokens = [...new Set(query.split(/\s+/).filter(Boolean))];
    const items = query
      ? [...catalog.values()]
          .map((item) => ({ item, score: rank(item, tokens, query) }))
          .filter((match) => match.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((match) => match.item)
      : shortcuts;
    if (!preserve) navigated = false;
    const previous = navigated ? nodes[selected]?.dataset.key : undefined;
    clear.hidden = input.value.length === 0;
    retry.hidden = !failed;
    const fragment = document.createDocumentFragment();
    nodes = [];
    const grouped = new Map<string, Indexed[]>();
    for (const entry of items) {
      const { item } = entry;
      const label = query || item.action ? item.kind : zh ? '快捷入口' : 'Quick links';
      const group = grouped.get(label) ?? [];
      group.push(entry);
      grouped.set(label, group);
    }
    for (const [label, group] of grouped) {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.className = 'command-group-title';
      heading.textContent = label;
      heading.id = 'command-heading-' + nodes.length;
      section.setAttribute('role', 'group');
      section.setAttribute('aria-labelledby', heading.id);
      section.append(heading);
      for (const { item, title: foldedTitle, detail: foldedDetail } of group) {
        const node: HTMLElement = item.action ? document.createElement('button') : document.createElement('a');
        node.className = 'command-item';
        node.id = 'command-option-' + nodes.length;
        node.dataset.key = key(item);
        node.tabIndex = -1;
        node.setAttribute('role', 'option');
        node.setAttribute('aria-selected', 'false');
        if (node instanceof HTMLAnchorElement) node.href = item.href;
        if (node instanceof HTMLButtonElement) node.type = 'button';
        const title = document.createElement('span');
        highlight(title, item.title, tokens);
        const copy = document.createElement('span');
        copy.className = 'command-copy';
        copy.append(title);
        const detail = item.description;
        if (detail) {
          const description = document.createElement('small');
          description.className = 'command-description';
          const match = tokens.find((token) => !foldedTitle.includes(token) && foldedDetail.includes(token));
          const start = match ? Math.max(0, foldedDetail.indexOf(match) - 12) : 0;
          highlight(description, start ? '…' + detail.slice(start) : detail, tokens);
          copy.append(description);
        }
        node.append(copy);
        const index = nodes.length;
        node.addEventListener('pointermove', (event) => {
          if (event.pointerType === 'mouse' && (event.movementX || event.movementY) && index !== selected) {
            navigated = true;
            select(index);
          }
        });
        node.addEventListener('click', (event) => {
          if (!item.action && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
          panel.close();
          item.action?.();
        });
        section.append(node);
        nodes.push(node);
      }
      fragment.append(section);
    }
    results.replaceChildren(fragment);
    const retained = previous ? nodes.findIndex((node) => node.dataset.key === previous) : -1;
    select(Math.max(0, retained), retained > 0);
    if (retained <= 0) results.scrollTop = 0;
    input.setAttribute('aria-expanded', String(nodes.length > 0));
    if (failed) status.textContent = zh ? '暂时只能搜索快捷入口' : 'Only quick links are available';
    else if (!query) status.textContent = '';
    else if (!loaded) status.textContent = zh ? '正在搜索…' : 'Searching…';
    else if (items.length)
      status.textContent = zh
        ? `${items.length} 项结果`
        : `${items.length} ${items.length === 1 ? 'result' : 'results'}`;
    else status.textContent = zh ? '没有匹配项，试试更短的关键词。' : 'No matches. Try a shorter search.';
  };

  const load = () => {
    if (!loading) {
      failed = false;
      loading = fetch('/search-index.json', { credentials: 'same-origin', cache: 'no-cache', signal })
        .then((response) => {
          if (!response.ok) throw new Error('Index unavailable');
          return response.json() as Promise<SearchItem[]>;
        })
        .then((items) => {
          for (const entry of items) {
            if (
              entry?.lang !== lang ||
              typeof entry.title !== 'string' ||
              typeof entry.kind !== 'string' ||
              typeof entry.description !== 'string' ||
              typeof entry.href !== 'string' ||
              !entry.href.startsWith('/') ||
              new URL(entry.href, location.href).origin !== location.origin
            )
              continue;
            const id = key(entry);
            const name = pageNames[entry.href.slice(prefix.length)];
            const shortcut = catalog.get(id)?.item;
            const { title, href, kind, description } = entry;
            catalog.set(
              id,
              prepare({
                lang,
                title,
                href,
                kind: shortcut?.kind ?? kind,
                description: name ?? shortcut?.description ?? description,
                keywords: [description, shortcut?.title].join(' '),
              }),
            );
          }
          loaded = true;
        })
        .catch(() => {
          failed = true;
          loading = undefined;
        })
        .finally(() => render(true));
    }
    return loading;
  };

  // The phone keyboard can resize the visual viewport without changing 100dvh.
  const viewport = window.visualViewport;
  const fit = () => {
    if (!panel.open || !viewport || viewport.scale !== 1) return;
    panel.style.setProperty('--command-height', Math.floor(viewport.height) + 'px');
    panel.style.setProperty('--command-top', Math.max(0, viewport.offsetTop) + 'px');
    panel.toggleAttribute('data-compact', viewport.height < 430);
  };
  viewport?.addEventListener('resize', fit, { signal });
  viewport?.addEventListener('scroll', fit, { signal });
  const open = (opener: HTMLElement | null) => {
    if (panel.open) {
      input.focus({ preventScroll: true });
      input.select();
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    trigger = opener;
    composing = false;
    input.value = '';
    panel.showModal();
    fit();
    void load();
    render();
    input.focus({ preventScroll: true });
  };

  document.querySelectorAll<HTMLButtonElement>('[data-command-open]').forEach((button) => {
    button.hidden = false;
    button.setAttribute('aria-keyshortcuts', 'Control+k Meta+k');
    button.setAttribute('aria-controls', panel.id);
    button.addEventListener('click', () => open(button), { signal });
  });
  panel.querySelector('[data-command-close]')?.addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (panel.open) return;
    input.setAttribute('aria-expanded', 'false');
    trigger?.focus({ preventScroll: true });
  });
  panel.addEventListener('cancel', (event) => {
    if (composing) event.preventDefault();
  });
  clear.addEventListener('click', () => {
    composing = false;
    input.value = '';
    input.focus({ preventScroll: true });
    render();
  });
  retry.addEventListener('click', () => {
    input.focus({ preventScroll: true });
    void load();
    render();
  });
  input.addEventListener('compositionstart', () => {
    composing = true;
  });
  input.addEventListener('compositionend', () => {
    composing = false;
    render();
  });
  input.addEventListener('input', () => render());
  panel.addEventListener('click', (event) => {
    if (event.target !== panel) return;
    const bounds = panel.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      panel.close();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.isComposing && !composing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        open(document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }
    },
    { signal },
  );
  panel.addEventListener('keydown', (event) => {
    if (event.isComposing || composing || event.keyCode === 229) return;
    if (event.key === 'Escape' && panel.open) {
      event.preventDefault();
      panel.close();
      return;
    }
    if (document.activeElement !== input || !nodes.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      navigated = true;
      select((selected + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length, true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      nodes[selected]?.click();
    }
  });
}
