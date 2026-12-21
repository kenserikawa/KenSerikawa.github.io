import {
  CATEGORIES, CATEGORY_LABELS, categorize, defaultReviewDate, formatDayTitle, formatWeekRange,
  pendingSeeds, resolveEntry, shiftWeek, summarizeWeek, toDateKey, weekRange, withEntry,
} from '../core.js';
import { gardenBed, glyph, h, icon, showToast } from '../ui.js';

const RESOLVED_MESSAGE = {
  opened: 'Ahora es Buena Suerte',
  'not-opened': 'Ahora es Buena intención',
};

let weekKey = null;

const seedId = (entry) => `seed-${entry.id}`;

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function countsList(summary) {
  return h('ul', { class: 'counts' },
    CATEGORIES.map((c) => h('li', {},
      icon(c),
      h('span', {}, CATEGORY_LABELS[c]),
      h('span', { class: 'counts__n' }, String(summary.counts[c])))));
}

function seedItem(ctx, entry) {
  const resolve = (outcome) => {
    const saved = ctx.update((d) => ({
      ...d,
      entries: d.entries.map((e) => (e.id === entry.id && categorize(e) === 'por-ver' ? resolveEntry(e, outcome, ctx.now()) : e)),
    }));
    if (!saved) return;
    const toast = showToast({
      message: RESOLVED_MESSAGE[outcome],
      actionLabel: 'Deshacer',
      onAction: () => {
        ctx.update((d) => ({ ...d, entries: withEntry(d.entries, entry) }));
        document.getElementById(seedId(entry))?.querySelector('button')?.focus();
      },
      fallbackFocus: () => document.getElementById('seeds-title'),
    });
    toast.action.focus();
  };
  return h('li', { class: 'seed', id: seedId(entry) },
    h('div', { class: 'seed__head' },
      icon('por-ver'),
      h('div', {},
        h('p', { class: 'row__text' }, entry.text),
        h('p', { class: 'seed__date' }, formatDayTitle(entry.date)))),
    h('div', { class: 'actions seed__actions' },
      h('button', { type: 'button', class: 'button', onclick: () => resolve('opened'), 'aria-label': `Abrió algo: ${entry.text}` }, 'Abrió algo'),
      h('button', { type: 'button', class: 'button', onclick: () => resolve('not-opened'), 'aria-label': `No abrió: ${entry.text}` }, 'No abrió')));
}

function dayBlock(day) {
  return h('section', { class: 'day', 'aria-label': formatDayTitle(day.date) },
    h('h3', {}, formatDayTitle(day.date)),
    h('ul', { class: 'rows' },
      day.entries.map((entry) => {
        const category = categorize(entry);
        return h('li', { class: 'row' },
          icon(category),
          h('span', { class: 'row__text' }, entry.text),
          h('span', { class: 'row__meta' }, CATEGORY_LABELS[category]));
      })));
}

export function renderWeek(root, ctx, { animate = false } = {}) {
  const now = ctx.now();
  const today = toDateKey(now);
  const current = defaultReviewDate(now);
  if (!weekKey || weekKey > today) weekKey = current;
  const summary = summarizeWeek(ctx.data.entries, weekKey);
  const isCurrentWeek = summary.start === weekRange(current).start;
  const seeds = pendingSeeds(ctx.data.entries);
  const days = summary.days.filter((day) => day.entries.length);
  const total = days.reduce((n, day) => n + day.entries.length, 0);

  const go = (delta) => {
    weekKey = shiftWeek(weekKey, delta);
    const reachedCurrent = weekRange(weekKey).start === weekRange(current).start;
    ctx.refresh({ focus: delta > 0 && !reachedCurrent ? '#next-week' : '#prev-week' });
  };

  const emptyNote = isCurrentWeek
    ? h('p', { class: 'muted' }, 'Aún no has plantado nada esta semana. ', h('a', { href: '#hoy' }, 'Haz el repaso de hoy'))
    : h('p', { class: 'muted' }, 'Esta semana no apuntaste nada.');

  root.append(h('div', { class: 'view' },
    h('header', { class: 'view-header' },
      h('h1', { tabindex: '-1' }, 'Semana'),
      h('div', { class: 'week-nav' },
        h('button', { type: 'button', id: 'prev-week', class: 'icon-button', 'aria-label': 'Semana anterior', 'aria-describedby': 'week-range', onclick: () => go(-1) }, glyph('chevron-left')),
        h('p', { id: 'week-range', class: 'week-nav__range' }, formatWeekRange(summary.start, summary.end, now)),
        h('button', { type: 'button', id: 'next-week', class: 'icon-button', 'aria-label': 'Semana siguiente', 'aria-describedby': 'week-range', disabled: isCurrentWeek, onclick: () => go(1) }, glyph('chevron-right')))),
    h('section', { class: 'section', 'aria-labelledby': 'garden-title' },
      h('h2', { id: 'garden-title' }, 'El huerto'),
      total ? h('p', { class: 'muted' }, `${plural(total, 'hecho', 'hechos')}, una planta por cada uno, en el orden en que pasaron.`) : emptyNote,
      gardenBed({ entries: days.flatMap((day) => day.entries), name: 'El huerto de esta semana', animate }),
      countsList(summary)),
    seeds.length
      ? h('section', { class: 'section', 'aria-labelledby': 'seeds-title' },
        h('h2', { id: 'seeds-title', tabindex: '-1' }, 'Por ver'),
        h('p', { class: 'muted' }, 'Semillas de cualquier semana. Márcalas cuando sepas si abrieron algo.'),
        h('ul', { class: 'rows' }, seeds.map((entry) => seedItem(ctx, entry))))
      : h('h2', { id: 'seeds-title', tabindex: '-1', class: 'visually-hidden' }, 'No queda nada por ver'),
    days.length
      ? h('section', { class: 'section', 'aria-labelledby': 'days-title' },
        h('h2', { id: 'days-title' }, 'Día a día'),
        days.map(dayBlock))
      : null));
}
