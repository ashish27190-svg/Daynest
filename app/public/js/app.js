import { get, post, put, patch } from './api.js';
import { drawCountdowns, moveEvent, openSearch, quickAddBar } from './calendar-extras.js';
import { dayEvents, eventCard, renderCalendar, shiftDate, viewRange, viewTitle } from './calendar-view.js';
import { openChoreEditor, openRewards, renderChoreBoard, toggleItem } from './chores.js';
import { openEventDetails, openEventEditor } from './event-editor.js';
import { renderListsPage } from './lists.js';
import { renderMealsPage } from './meals.js';
import { canPromptInstall, maybeShowIosHint, onInstallAvailabilityChange, promptInstall, registerServiceWorker } from './pwa.js';
import { renderSettings } from './settings.js';
import { add, addDays, avatar, clear, fmtDate, h, modal, parseYmd, sameDay, toast, ymd } from './util.js';

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('hearth.prefs') || '{}');
  } catch {
    return {};
  }
})();

const state = {
  user: null,
  calendars: [],
  members: [],
  lists: [],
  events: [],
  items: [],
  view: saved.view || 'week',
  date: new Date(),
  choreDay: ymd(new Date()),
  memberFilter: new Set(saved.memberFilter || []),
  weekStartsOn: saved.weekStartsOn ?? 0,
};

function persist() {
  try {
    localStorage.setItem('hearth.prefs', JSON.stringify({ view: state.view, memberFilter: [...state.memberFilter], weekStartsOn: state.weekStartsOn }));
  } catch {
    /* storage unavailable */
  }
}

const main = document.getElementById('main');
const topbar = document.getElementById('topbar');

const app = {
  state,
  async reload() {
    const [c, m, l] = await Promise.all([get('/calendars'), get('/members'), get('/lists')]);
    state.calendars = c.calendars;
    state.members = m.members;
    state.lists = l.lists;
  },
  renderChrome,
  route,
};

function currentTab() {
  return (location.hash.slice(1).split(/[/?]/)[0] || 'today').toLowerCase();
}

function renderChrome() {
  const tab = currentTab();
  add(clear(topbar),
    h('a', { class: 'brand', href: '#today' }, h('span', { class: 'brand-mark' }, '◐'), 'DayNest'),
    h(
      'nav',
      { class: 'tabs' },
      [
        ['today', 'Today'],
        ['calendar', 'Plan'],
        ['family', 'Family'],
        ['lifestyle', 'Grow'],
        ['life', 'Life'],
      ].map(([id, label]) => h('a', { href: `#${id}`, class: (tab === id || (id === 'family' && ['chores','lists','meals'].includes(tab))) ? 'active' : '' }, label)),
    ),
    h('span', { class: 'grow' }),
    h('a',{class:'btn ghost',href:'#settings'},'Settings'),
    canPromptInstall() ? h('button', { class: 'btn ghost', onclick: () => promptInstall() }, '⬇ Install app') : null,
    h('a', { class: 'btn ghost hide-s', href: '/display', target: '_blank', rel: 'noopener', title: 'Open the wall display view' }, '🖥️ Display'),
    h(
      'button',
      {
        class: 'btn ghost',
        title: `Signed in as ${state.user.email}`,
        onclick: async () => {
          await post('/auth/logout');
          location.href = '/login';
        },
      },
      h('span', { class: 'hide-s' }, `${state.user.name} · `),
      'Sign out',
    ),
  );
}

// --- Calendar ---------------------------------------------------------------

const calendarsById = () => new Map(state.calendars.map((c) => [c.id, c]));
const membersById = () => new Map(state.members.map((m) => [m.id, m]));

function visibleEvents() {
  const cals = calendarsById();
  return state.events.filter((ev) => {
    const cal = cals.get(ev.calendarId);
    if (!cal || !cal.visible) return false;
    if (state.memberFilter.size && !state.memberFilter.has(cal.memberId || 'none')) return false;
    return true;
  });
}

function eventContext(onChange) {
  const cals = calendarsById();
  return {
    calendars: state.calendars,
    calendarsById: cals,
    membersById: membersById(),
    colorFor: (ev) => cals.get(ev.calendarId)?.color || '#8d7b6a',
    defaultCalendarId: state.calendars.find((c) => c.writable && c.isOwner)?.id,
    onChange,
  };
}

let loadToken = 0;
async function loadEvents() {
  const { start, end } = viewRange(state.view, state.date, state.weekStartsOn);
  const token = ++loadToken;
  const { events } = await get(`/events?from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`);
  if (token === loadToken) state.events = events;
}

function daySheet(day, ctx) {
  const list = dayEvents(visibleEvents(), day);
  const m = modal({
    title: fmtDate(day),
    content: h(
      'div',
      { class: 'agenda-list' },
      list.length ? list.map((ev) => eventCard(ev, { ...ctx, now: new Date(), onEvent: (e) => (m.close(), openEventDetails(e, ctx)) })) : h('p', { class: 'muted' }, 'Nothing planned.'),
    ),
    actions: [h('button', { class: 'btn primary', onclick: () => (m.close(), openEventEditor({ ...ctx, date: day })) }, '+ Add event')],
  });
}

function memberChips(onChange) {
  const inUse = new Set(state.calendars.filter((c) => c.visible).map((c) => c.memberId || 'none'));
  const people = state.members.filter((m) => inUse.has(m.id));
  if (!people.length) return null;
  const chipsEl = h('div', { class: 'chips' });
  const draw = () => {
    add(clear(chipsEl),
      h('button', { class: `chip${state.memberFilter.size ? '' : ' on'}`, onclick: () => (state.memberFilter.clear(), persist(), draw(), onChange()) }, 'Everyone'),
      people.map((m) =>
        h(
          'button',
          {
            class: `chip${state.memberFilter.has(m.id) ? ' on' : ''}`,
            style: { '--c': m.color },
            onclick: () => {
              if (state.memberFilter.has(m.id)) state.memberFilter.delete(m.id);
              else state.memberFilter.add(m.id);
              persist();
              draw();
              onChange();
            },
          },
          avatar(m, 'sm'),
          m.name,
        ),
      ),
      inUse.has('none') && state.memberFilter.size
        ? h('button', { class: `chip${state.memberFilter.has('none') ? ' on' : ''}`, onclick: () => (state.memberFilter.has('none') ? state.memberFilter.delete('none') : state.memberFilter.add('none'), persist(), draw(), onChange()) }, 'Unassigned')
        : null,
    );
  };
  draw();
  return chipsEl;
}

function calendarMenu(onChange) {
  const button = h('button', { class: 'btn ghost' }, 'Calendars ▾');
  button.addEventListener('click', () => {
    const m = modal({
      title: 'Show calendars',
      content: h(
        'div',
        { class: 'list' },
        state.calendars.map((cal) => {
          const input = h('input', { type: 'checkbox', checked: cal.visible });
          input.addEventListener('change', async () => {
            cal.visible = input.checked;
            onChange();
            await put(`/calendars/${cal.id}/prefs`, { visible: input.checked }).catch((e) => toast(e.message, 'error'));
          });
          return h('label', { class: 'list-row check' }, input, h('span', { class: 'swatch', style: { background: cal.color } }), h('span', { class: 'grow' }, cal.name), cal.isOwner ? null : h('small', { class: 'muted' }, cal.ownerName));
        }),
      ),
      actions: [h('a', { class: 'btn ghost', href: '#settings/calendars', onclick: () => m.close() }, 'Manage'), h('button', { class: 'btn primary', onclick: () => m.close() }, 'Done')],
    });
  });
  return button;
}

async function renderCalendarPage() {
  const title = h('h1', { class: 'page-title' });
  const root = h('div', { class: 'calendar-root' });
  const countdowns = h('div', { class: 'countdowns', hidden: true });
  const draw = () => {
    const ctx = eventContext(refresh);
    title.textContent = viewTitle(state.view, state.date, state.weekStartsOn);
    renderCalendar(root, {
      ...ctx,
      view: state.view,
      date: state.date,
      events: visibleEvents(),
      weekStartsOn: state.weekStartsOn,
      onEvent: (ev) => openEventDetails(ev, ctx),
      onDay: (day, more) => (state.view === 'month' || more ? daySheet(day, ctx) : openEventEditor({ ...ctx, date: day })),
      onSlot: (startAt) => openEventEditor({ ...ctx, startAt }),
      // Drag an event to another day (computers only; touch screens use Edit).
      canMove: (ev) => Boolean(ctx.calendarsById.get(ev.calendarId)?.writable) && !window.matchMedia('(pointer: coarse)').matches,
      onMove: (ev, day) => moveEvent(ev, day, ctx),
    });
  };
  const refresh = async () => {
    try {
      await loadEvents();
    } catch (err) {
      toast(err.message, 'error');
    }
    draw();
    const ctx = eventContext(refresh);
    drawCountdowns(countdowns, ctx.colorFor);
  };
  const go = (dir) => {
    state.date = dir === 0 ? new Date() : shiftDate(state.view, state.date, dir);
    refresh();
  };
  const views = h(
    'div',
    { class: 'segmented', role: 'group', 'aria-label': 'View' },
    [
      ['month', 'Month'],
      ['week', 'Week'],
      ['day', 'Day'],
      ['agenda', 'Schedule'],
    ].map(([v, label]) =>
      h(
        'button',
        {
          class: state.view === v ? 'on' : '',
          'aria-pressed': String(state.view === v),
          onclick: (e) => {
            state.view = v;
            persist();
            views.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
            refresh();
          },
        },
        label,
      ),
    ),
  );
  add(clear(main),
    h(
      'div',
      { class: 'toolbar' },
      h('button', { class: 'btn', onclick: () => go(0) }, 'Today'),
      h('button', { class: 'icon-btn', 'aria-label': 'Previous', onclick: () => go(-1) }, '‹'),
      h('button', { class: 'icon-btn', 'aria-label': 'Next', onclick: () => go(1) }, '›'),
      title,
      h('span', { class: 'grow' }),
      views,
      h(
        'button',
        {
          class: 'icon-btn',
          'aria-label': 'Search',
          title: 'Search',
          onclick: () =>
            openSearch(eventContext(refresh), (ev) => {
              state.date = new Date(ev.allDay ? `${ev.start}T12:00` : ev.start);
              refresh().then(() => openEventDetails(ev, eventContext(refresh)));
            }),
        },
        '🔍',
      ),
      h('button', { class: 'btn primary', onclick: () => openEventEditor({ ...eventContext(refresh), date: sameDay(state.date, new Date()) ? null : state.date }) }, '+ Event'),
    ),
    quickAddBar(
      () => ({
        ...eventContext(refresh),
        onChange: (start) => {
          // Jump to the new event if it's outside the current view.
          const { start: from, end: to } = viewRange(state.view, state.date, state.weekStartsOn);
          if (start && (start < from || start >= to)) state.date = start;
          refresh();
        },
      }),
      (extra) => openEventEditor({ ...eventContext(refresh), ...extra }),
    ),
    countdowns,
    h('div', { class: 'toolbar sub' }, memberChips(draw), h('span', { class: 'grow' }), calendarMenu(draw)),
    root,
  );
  draw();
  await refresh();
  pageRefresh = refresh;
}

// --- Chores -----------------------------------------------------------------

/** Chore charts only; grocery and to-do checklists live on the Lists tab. */
const choreLists = () => state.lists.filter((l) => l.kind !== 'checklist');

async function renderChoresPage() {
  const title = h('h1', { class: 'page-title' });
  const root = h('div', { class: 'chores-root' });
  let stars = {};
  const refresh = async () => {
    try {
      const [{ items }, starRes] = await Promise.all([get(`/items?day=${state.choreDay}`), get('/stars')]);
      state.items = items;
      stars = starRes.balances;
    } catch (err) {
      toast(err.message, 'error');
    }
    draw();
  };
  const editorCtx = (extra) => ({ lists: choreLists(), members: state.members, onChange: refresh, ...extra });
  const draw = () => {
    const day = parseYmd(state.choreDay);
    title.textContent = sameDay(day, new Date()) ? `Today · ${fmtDate(day, { month: 'long', day: 'numeric' })}` : fmtDate(day);
    renderChoreBoard({
      root,
      items: state.items,
      lists: choreLists(),
      members: state.members,
      stars,
      day: state.choreDay,
      onToggle: async (item, done, button) => {
        await toggleItem(item, done, state.choreDay, button).catch(() => {});
        stars = (await get('/stars').catch(() => ({ balances: stars }))).balances;
        draw();
      },
      onEdit: (item) => openChoreEditor(editorCtx({ item })),
      onAdd: (memberId) => openChoreEditor(editorCtx({ memberId })),
    });
  };
  const go = (n) => {
    state.choreDay = n === 0 ? ymd(new Date()) : ymd(addDays(parseYmd(state.choreDay), n));
    refresh();
  };
  add(clear(main),
    h(
      'div',
      { class: 'toolbar' },
      h('button', { class: 'btn', onclick: () => go(0) }, 'Today'),
      h('button', { class: 'icon-btn', 'aria-label': 'Previous day', onclick: () => go(-1) }, '‹'),
      h('button', { class: 'icon-btn', 'aria-label': 'Next day', onclick: () => go(1) }, '›'),
      title,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => openRewards({ members: state.members, onChange: refresh }).catch((e) => toast(e.message, 'error')) }, '⭐ Rewards'),
      h('button', { class: 'btn primary', onclick: () => openChoreEditor(editorCtx()) }, '+ Chore'),
    ),
    choreLists().length ? root : h('div', { class: 'card pad' }, h('p', {}, 'You have no chore lists.'), h('a', { class: 'btn primary', href: '#settings/lists' }, 'Create a list')),
  );
  await refresh();
  pageRefresh = refresh;
}


async function renderTodayPage() {
  const root = h('div', { class: 'stack dn-today' });
  const wins = h('section', {class:'dn-wins stack'}, h('h2',{},'Little wins'),h('p',{class:'muted'},'Loading your progress…'));
  const schedule = h('section', { class: 'card stack' });
  const summary = h('section', { class: 'card stack' });
  const refresh = async () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = addDays(start, 1);
    const ctx = eventContext(refresh);
    add(clear(schedule), h('h2', {}, "Today's schedule"), h('p', { class: 'muted' }, 'Loading…'));
    try {
      const { events } = await get(`/events?from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`);
      const visible = events.filter(ev => ctx.calendarsById.get(ev.calendarId)?.visible);
      const list = dayEvents(visible, now);
      const span=end-start;
      const timed=list.filter(ev=>!ev.allDay && Number.isFinite(+ev._start) && Number.isFinite(+ev._end));
      const rhythm=h('section',{class:'dn-rhythm'},h('h3',{},'Day Rhythm'),h('div',{class:'dn-rhythm-track','aria-hidden':'true'},...timed.map(ev=>{
        const left=Math.max(0,(ev._start-start)/span*100),right=Math.min(100,(ev._end-start)/span*100);
        return h('span',{class:'dn-rhythm-block',style:{left:left+'%',width:Math.max(0,right-left)+'%'}});
      })),h('div',{class:'dn-rhythm-labels','aria-hidden':'true'},...['00:00','06:00','12:00','18:00','24:00'].map(t=>h('span',{},t))),h('p',{class:'muted'},timed.length+' timed events · unmarked time is not necessarily free.'));
      add(clear(schedule), h('div', { class: 'row wrap gap' }, h('h2', { class: 'grow' }, "Today's schedule"), h('button', { class: 'btn primary', onclick: () => openEventEditor({ ...ctx, date: now }) }, '+ Event')),
        rhythm, list.length ? h('div', { class: 'agenda-list' }, list.map(ev => eventCard(ev, { ...ctx, now, onEvent: e => openEventDetails(e, ctx) }))) : h('p', { class: 'muted' }, 'Nothing planned today.'));
    } catch (err) {
      add(clear(schedule), h('h2', {}, "Today's schedule"), h('p', { class: 'error-text' }, err.message), h('button', { class: 'btn', onclick: refresh }, 'Retry'));
    }
  };
  add(summary, h('h2', {}, 'Family essentials'), h('div', { class: 'row wrap gap' },
    h('a', { class: 'btn', href: '#chores' }, 'Chores & rewards'),
    h('a', { class: 'btn', href: '#lists' }, 'Lists & groceries'),
    h('a', { class: 'btn', href: '#meals' }, 'Meal planner'),
    h('a', { class: 'btn', href: '#calendar' }, 'Full calendar')));
  const loadWins = async () => {
    try {
      const date=ymd(new Date());
      const [{daily},{goals},{habits}]=await Promise.all([get('/lifestyle/daily/'+date),get('/lifestyle/goals'),get('/lifestyle/habits/'+date)]);
      const scheduled=habits.filter(x=>!x.archived_at && (!x.weekdays || x.weekdays.includes(new Date().getDay())));
      const done=scheduled.filter(x=>x.completed.includes(date)).length;
      const tile=(name,value,max,unit,kind)=>h('a',{class:'dn-win dn-win-'+kind,href:'#lifestyle'},h('span',{class:'dn-win-art','aria-hidden':'true'},kind==='water'?'◒':kind==='read'?'▥':'◎'),h('strong',{},name),h('span',{},value==null?'Not recorded':value+' '+unit),max>0?h('progress',{max,value:Math.min(max,value||0),'aria-label':name+' progress'}):null);
      add(clear(wins),h('h2',{},'Little wins'),h('div',{class:'dn-win-grid'},tile('Hydration',daily.water_ml,goals.water_ml,'ml','water'),tile('Reading',daily.reading_minutes,goals.reading_minutes,'min','read'),tile('Habits',done,scheduled.length,'done','habit')));
    }catch(e){add(clear(wins),h('h2',{},'Little wins'),h('p',{class:'muted'},'Progress unavailable.'),h('button',{class:'btn',onclick:loadWins},'Retry'));}
  };
  add(root, h('div', { class: 'dn-hero stack' }, h('p', { class: 'dn-eyebrow' }, fmtDate(new Date())), h('h1', {}, 'Make today yours.'), h('p', {}, 'Hello, ' + state.user.name + '. A little progress, a little togetherness.'),h('a',{class:'btn',href:'#calendar'},'Plan your day')), wins, quickAddBar(() => ({ ...eventContext(refresh), onChange: refresh }), extra => openEventEditor({ ...eventContext(refresh), ...extra })), schedule, summary);
  add(clear(main), root);
  pageRefresh = () => Promise.all([refresh(),loadWins()]);
  await pageRefresh();
}


function renderFamilyPage() {
  const links=[['chores','Chores & rewards','Share responsibilities and celebrate little wins.'],['lists','Lists & groceries','Keep household essentials together.'],['meals','Meal planner','Plan meals for the days ahead.'],['calendar','Family calendar','See what everyone has planned.']];
  add(clear(main),h('div',{class:'dn-today stack'},h('section',{class:'dn-hero stack'},h('h1',{},'Together at home.'),h('p',{},'A shared space for everyday family life.')),h('div',{class:'dn-family-grid'},...links.map(([id,title,description])=>h('a',{class:'dn-win',href:'#'+id},h('h2',{},title),h('p',{},description))))));
}
async function renderLifestylePage() {
  const lifeMode=currentTab()==='life';
  const root = h('section', { class: 'card stack dn-growth' });
  const heading=h('section',{class:'dn-hero stack'},h('p',{class:'dn-eyebrow'},lifeMode?'Life · Private space':'Grow · Personal studio'),h('h1',{},lifeMode?'Life in chapters.':'My lifestyle'),h('p',{},lifeMode?'Make room for reflection and the things that matter.':'Small steps, at your own pace.'),h('p',{},'Private daily records. Not shown on family displays.'));
  add(clear(main),heading,root);
  root.hidden=lifeMode;
  const day = h('input', {type:'date', value:ymd(new Date()), 'aria-label':'Record date'});
  if(lifeMode)add(heading,day);
  let version=0;
  const refresh=async()=>{
    const token=++version, date=day.value;
    add(clear(root), lifeMode?null:day, h('p',{},'Loading…'));
    try {
      const [{daily},{goals}]=await Promise.all([get('/lifestyle/daily/'+encodeURIComponent(date)),get('/lifestyle/goals')]);
      if(token!==version)return;
      const water=h('input',{type:'number',min:0,max:20000,step:1,value:daily.water_ml??''});
      const reading=h('input',{type:'number',min:0,max:1440,step:1,value:daily.reading_minutes??''});
      const status=h('p',{'aria-live':'polite',class:'muted'});
      const save=h('button',{class:'btn primary',onclick:async()=>{
        if(!water.checkValidity()||!reading.checkValidity()){status.textContent='Enter valid daily totals.';return;}
        save.disabled=true;day.disabled=true;
        try{await put('/lifestyle/daily/'+encodeURIComponent(date),{water_ml:water.value===''?null:Number(water.value),reading_minutes:reading.value===''?null:Number(reading.value)});status.textContent='Saved to your account.';await loadReview();}
        catch(e){status.textContent=e.message;}
        finally{save.disabled=false;day.disabled=false;}
      }},'Save daily totals');
      const sleep=h('input',{type:'number',min:0,max:1440,step:1,value:daily.sleep_minutes??'',placeholder:'Not recorded'});
      const mood=h('select',{'aria-label':'Mood'},...[[ '', 'Not recorded'],['1','Very low'],['2','Low'],['3','Okay'],['4','Good'],['5','Very good']].map(([value,label])=>h('option',{value,selected:String(daily.mood??'')===value},label)));
      const wellbeingStatus=h('p',{'aria-live':'polite',class:'muted'});
      const wellbeingSave=h('button',{class:'btn primary',onclick:async()=>{
        if(!sleep.checkValidity()){wellbeingStatus.textContent='Enter sleep in minutes, between 0 and 1440.';return;}
        wellbeingSave.disabled=true;
        try{await put('/lifestyle/wellbeing/'+encodeURIComponent(date),{sleep_minutes:sleep.value===''?null:Number(sleep.value),mood:mood.value===''?null:Number(mood.value)});wellbeingStatus.textContent='Private check-in saved.';await loadReview();}
        catch(e){wellbeingStatus.textContent=e.message;}
        finally{wellbeingSave.disabled=false;}
      }},'Save check-in');
      const wellbeing=h('section',{class:'dn-lifestyle-tile'},h('h2',{},'Sleep & mood'),h('p',{class:'muted'},'Optional private check-in. Leave blank to clear a record.'),h('label',{class:'field'},'Sleep (minutes)',sleep),h('label',{class:'field'},'How are you feeling?',mood),wellbeingSave,wellbeingStatus);
      const waterMeter=h('progress',{class:'dn-water-meter',max:goals.water_ml||2000,value:Math.min(goals.water_ml||2000,daily.water_ml),'aria-label':'Water progress'});
      const readingMeter=h('progress',{class:'dn-reading-meter',max:goals.reading_minutes||20,value:Math.min(goals.reading_minutes||20,daily.reading_minutes),'aria-label':'Reading progress'});
      const waterLabel=h('strong',{}),readingLabel=h('strong',{});
      const glassFill=h('div',{class:'dn-glass-fill'});
      const glass=h('div',{class:'dn-glass','aria-hidden':'true'},glassFill);
      const shelf=h('div',{class:'dn-bookshelf','aria-hidden':'true'},...Array.from({length:10},(_,i)=>h('span',{class:'dn-book',style:{height:(32+(i%3)*7)+'px'}})));
      const draw=()=>{
        waterMeter.value=Math.max(0,Math.min(goals.water_ml||2000,Number(water.value)||0));
        readingMeter.value=Math.max(0,Math.min(goals.reading_minutes||20,Number(reading.value)||0));
        glassFill.style.height=(100*waterMeter.value/waterMeter.max)+'%';
        [...shelf.children].forEach((book,i)=>book.classList.toggle('filled',i<Math.floor(10*readingMeter.value/readingMeter.max)));
        waterLabel.textContent=water.value===''?'Not recorded':water.value+' ml logged';
        readingLabel.textContent=reading.value===''?'Not recorded':reading.value+' minutes logged';
      };
      const adjust=(input,delta,max)=>{input.value=Math.max(0,Math.min(max,(Number(input.value)||0)+delta));draw();status.textContent='Unsaved changes';};
      for(const input of [water,reading])input.addEventListener('input',()=>{draw();status.textContent='Unsaved changes';});
      draw();
      add(clear(root),lifeMode?null:day,h('div',{class:'dn-lifestyle-grid'},
        h('section',{class:'dn-lifestyle-tile'},h('h2',{},'Hydration'),glass,waterLabel,waterMeter,h('small',{class:'muted'},goals.water_ml?'Your goal: '+goals.water_ml+' ml':'Illustrative reference: 2,000 ml'),h('label',{class:'field'},'Water (ml)',water),h('div',{class:'row wrap'},h('button',{class:'btn',onclick:()=>adjust(water,-250,20000)},'−250 ml'),h('button',{class:'btn',onclick:()=>adjust(water,250,20000)},'+250 ml'),h('button',{class:'btn',onclick:()=>adjust(water,500,20000)},'+500 ml'))),
        h('section',{class:'dn-lifestyle-tile'},h('h2',{},'Reading'),shelf,readingLabel,readingMeter,h('small',{class:'muted'},goals.reading_minutes?'Your goal: '+goals.reading_minutes+' minutes':'Illustrative reference: 20 minutes'),h('label',{class:'field'},'Reading (minutes)',reading),h('div',{class:'row wrap'},h('button',{class:'btn',onclick:()=>adjust(reading,-10,1440)},'−10 min'),h('button',{class:'btn',onclick:()=>adjust(reading,10,1440)},'+10 min'),h('button',{class:'btn',onclick:()=>adjust(reading,20,1440)},'+20 min')))),save,status,wellbeing);
    }catch(e){if(token===version)add(clear(root),lifeMode?null:day,h('p',{class:'error-text'},e.message),h('button',{class:'btn',onclick:refresh},'Retry'));}
  };
  day.addEventListener('change',refresh);
  const habitsRoot=h('section',{class:'card stack'});
  add(main,habitsRoot);habitsRoot.hidden=lifeMode;
  let habitVersion=0;
  const loadHabits=async()=>{
    const token=++habitVersion,date=day.value;
    add(clear(habitsRoot),h('h2',{},'My habits'),h('p',{},'Loading…'));
    try{
      const {habits}=await get('/lifestyle/habits/'+encodeURIComponent(date));
      if(token!==habitVersion)return;
      const name=h('input',{type:'text',maxlength:100,placeholder:'New daily habit','aria-label':'New habit name'});
      const create=h('button',{class:'btn primary',onclick:async()=>{
        if(!name.value.trim())return;
        create.disabled=true;
        try{await post('/lifestyle/habits',{name:name.value.trim()});await loadHabits();}
        catch(e){toast(e.message,'error');create.disabled=false;}
      }},'Add habit');
      const active=habits.filter(x=>!x.archived_at);
      const garden=h('section',{class:'dn-garden stack'},h('h2',{},'Living Nest'),h('p',{},'Every recorded step helps your garden grow. No penalties for missed days. The garden reflects the last 12 weeks.'),active.length?h('div',{class:'dn-garden-grid'},...active.map(habit=>{
        const count=habit.completed.length;
        return h('article',{class:'dn-plant'},h('div',{class:'dn-plant-art','aria-hidden':'true'},h('span',{class:'dn-plant-stem'},...Array.from({length:Math.min(6,Math.ceil(count/2))},(_,i)=>h('span',{class:'dn-leaf',style:{bottom:(12+i*12)+'px'}}))),h('span',{class:'dn-pot'})),h('strong',{},habit.name),h('small',{},count+' recorded days in the last 12 weeks'));
      })):h('p',{},'Add a habit to plant your first seed.'));
      add(clear(habitsRoot),h('h2',{},'My habits'),h('div',{class:'row wrap'},name,create),garden,h('p',{class:'muted'},'Last 12 weeks · check off at your own pace.'),
        ...habits.map(habit=>{
          const done=habit.completed.includes(date);
          const scheduleDays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((label,i)=>{const input=h('input',{type:'checkbox',checked:habit.weekdays.includes(i)});return {input,label:h('label',{class:'row'},input,label)};});
          const schedule=h('div',{class:'row wrap'},...scheduleDays.map(x=>x.label),h('button',{class:'btn',onclick:async()=>{try{await put('/lifestyle/habits/'+habit.id+'/schedule',{weekdays:scheduleDays.flatMap((x,i)=>x.input.checked?[i]:[])});await loadHabits();}catch(e){toast(e.message,'error');}}},'Save schedule'));
          const edit=h('input',{type:'text',value:habit.name,maxlength:100,'aria-label':'Habit name'});
          const manage=async(archived)=>{try{await patch('/lifestyle/habits/'+habit.id,{name:edit.value.trim(),archived});await loadHabits();}catch(e){toast(e.message,'error');}};
          const toggle=h('button',{class:'btn', 'aria-pressed':String(done),onclick:async()=>{
            toggle.disabled=true;
            try{await put('/lifestyle/habits/'+habit.id+'/'+date,{done:!done});await loadHabits();}
            catch(e){toast(e.message,'error');toggle.disabled=false;}
          }},done?'Completed · Undo':'Mark complete');
          return h('div',{class:'card stack'},h('strong',{},habit.name+(habit.archived_at?' · Archived':'')),edit,h('div',{class:'row wrap'},h('button',{class:'btn',onclick:()=>manage(Boolean(habit.archived_at))},'Save name'),h('button',{class:'btn',onclick:()=>manage(!habit.archived_at)},habit.archived_at?'Restore':'Archive')),h('div',{class:'dn-habit-heatmap',role:'img','aria-label':habit.completed.length+' recorded completions in the last 84 days'},...Array.from({length:84},(_,i)=>{
            const d=ymd(addDays(parseYmd(date),i-83)),checked=habit.completed.includes(d);
            return h('span',{class:'dn-habit-cell'+(checked?' done':''),title:d+' '+(checked?'completed':'not recorded'),'aria-hidden':'true'});
          })),h('small',{class:'muted'},habit.completed.length+' recorded days · blank means not recorded'),habit.archived_at?null:schedule,habit.archived_at?null:h('small',{class:'muted'},habit.weekdays.includes(parseYmd(date).getDay())?'Scheduled today':'Optional today'),habit.archived_at?null:toggle);
        }));
    }catch(e){if(token===habitVersion)add(clear(habitsRoot),h('h2',{},'My habits'),h('p',{},e.message),h('button',{class:'btn',onclick:loadHabits},'Retry'));}
  };
  day.addEventListener('change',loadHabits);
  const review=h('section',{class:'card stack'});
  add(main,review);review.hidden=lifeMode;
  let reviewVersion=0;
  const loadReview=async()=>{
    const token=++reviewVersion,date=day.value;
    add(clear(review),h('h2',{},'Weekly review'),h('p',{},'Loading…'));
    try{
      const [{days},{goals}]=await Promise.all([get('/lifestyle/week/'+date),get('/lifestyle/goals')]);
      if(token!==reviewVersion)return;
      const waterGoal=h('input',{type:'number',min:1,max:20000,value:goals.water_ml??'',placeholder:'Optional'});
      const readingGoal=h('input',{type:'number',min:1,max:1440,value:goals.reading_minutes??'',placeholder:'Optional'});
      const status=h('p',{'aria-live':'polite'});
      const save=h('button',{class:'btn primary',onclick:async()=>{
        if(!waterGoal.checkValidity()||!readingGoal.checkValidity()){status.textContent='Enter valid goals.';return;}
        save.disabled=true;
        try{await put('/lifestyle/goals',{water_ml:waterGoal.value===''?null:Number(waterGoal.value),reading_minutes:readingGoal.value===''?null:Number(readingGoal.value)});status.textContent='Goals saved. Reopen Lifestyle to update meters.';}
        catch(e){status.textContent=e.message;}
        finally{save.disabled=false;}
      }},'Save goals');
      add(clear(review),h('h2',{},'Personal goals'),h('label',{class:'field'},'Water goal (ml)',waterGoal),h('label',{class:'field'},'Reading goal (minutes)',readingGoal),save,status,h('h2',{},'Last seven days'),
        ...Array.from({length:7},(_,i)=>{
          const d=ymd(addDays(parseYmd(date),i-6)),record=days.find(x=>x.day===d);
          return h('div',{class:'card stack'},h('strong',{},d),h('p',{},record?'Water: '+(record.water_ml===null?'Not recorded':record.water_ml+' ml')+' · Reading: '+(record.reading_minutes===null?'Not recorded':record.reading_minutes+' min'):'No daily record'),record?h('p',{class:'muted'},'Sleep: '+(record.sleep_minutes===null?'Not recorded':record.sleep_minutes+' min')+' · Mood: '+(record.mood??'Not recorded')):null);
        }));
    }catch(e){if(token===reviewVersion)add(clear(review),h('p',{},e.message),h('button',{class:'btn',onclick:loadReview},'Retry'));}
  };
  day.addEventListener('change',loadReview);
  const resetRoot=h('section',{class:'card stack'});
  add(main,resetRoot);resetRoot.hidden=!lifeMode;
  let resetVersion=0;
  const loadReset=async()=>{
    const token=++resetVersion,selected=parseYmd(day.value),week=ymd(addDays(selected,-((selected.getDay()+6)%7)));
    add(clear(resetRoot),h('h2',{},'Weekly reset'),h('p',{},'Loading…'));
    try{
      const {reset}=await get('/lifestyle/reset/'+week);
      if(token!==resetVersion)return;
      const fields=['wins','adjustment','priority'].map(key=>h('textarea',{rows:3,maxlength:2000,value:reset[key]}));
      const status=h('p',{'aria-live':'polite'});
      const save=h('button',{class:'btn primary',onclick:async()=>{
        save.disabled=true;
        try{await put('/lifestyle/reset/'+week,{wins:fields[0].value,adjustment:fields[1].value,priority:fields[2].value});status.textContent='Weekly reset saved privately.';}
        catch(e){status.textContent=e.message;}finally{save.disabled=false;}
      }},'Save weekly reset');
      add(clear(resetRoot),h('h2',{},'Weekly reset'),h('p',{class:'muted'},'Week starting '+week+' · private reflection'),...['What went well?','What would you change?','What matters most this week?'].map((label,i)=>h('label',{class:'field'},label,fields[i])),save,status);
    }catch(e){if(token===resetVersion)add(clear(resetRoot),h('p',{},e.message),h('button',{class:'btn',onclick:loadReset},'Retry weekly reset'));}
  };
  day.addEventListener('change',loadReset);
  const personal=h('section',{class:'card stack',id:'dn-personal'});add(main,personal);personal.hidden=!lifeMode;
  let personalVersion=0;
  const loadPersonal=async()=>{
    const token=++personalVersion,date=day.value;
    add(clear(personal),h('p',{},'Loading personal planner…'));
    try{
      const [journal,vision,year]=await Promise.all([get('/lifestyle/journal/'+date),get('/lifestyle/vision'),get('/lifestyle/year/'+date)]);
      if(token!==personalVersion)return;
      const entry=h('textarea',{rows:6,maxlength:20000,value:journal.body,'aria-label':'Private journal'});
      const status=h('p',{'aria-live':'polite'});
      const save=h('button',{class:'btn primary',onclick:async()=>{save.disabled=true;try{await put('/lifestyle/journal/'+date,{body:entry.value});status.textContent='Journal saved privately.';}catch(e){status.textContent=e.message;}finally{save.disabled=false;}}},'Save journal');
      const title=h('input',{maxlength:150,placeholder:'A goal or dream','aria-label':'Vision title'});
      const detail=h('textarea',{maxlength:2000,rows:2,placeholder:'Why it matters'});
      const create=h('button',{class:'btn',onclick:async()=>{if(!title.value.trim())return;create.disabled=true;try{await post('/lifestyle/vision',{title:title.value.trim(),detail:detail.value});await loadPersonal();}catch(e){toast(e.message,'error');create.disabled=false;}}},'Add vision goal');
      add(clear(personal),h('h2',{},'Private journal'),h('p',{class:'muted'},date),entry,save,status,h('h2',{},'Vision board'),h('div',{class:'dn-lifestyle-grid'},...vision.items.map(item=>h('article',{class:'dn-lifestyle-tile'},h('strong',{},item.title),h('p',{},item.detail),h('button',{class:'btn',onclick:async()=>{try{await patch('/lifestyle/vision/'+item.id,{done:!item.done});await loadPersonal();}catch(e){toast(e.message,'error');}}},item.done?'Achieved · reopen':'Mark achieved')))),title,detail,create,h('h2',{},'Annual progress · '+date.slice(0,4)),h('p',{class:'muted'},'Recorded days, not a compliance score.'),...Array.from({length:12},(_,i)=>{const m=year.months.find(x=>x.month===i+1);return h('div',{class:'card stack'},h('strong',{},new Date(2000,i,1).toLocaleString(undefined,{month:'long'})),h('p',{},m?'Hydration: '+m.water_days+' days · Reading: '+m.reading_minutes+' min · Sleep: '+m.sleep_days+' days':'No records'));}));
    }catch(e){if(token===personalVersion)add(clear(personal),h('p',{},e.message),h('button',{class:'btn',onclick:loadPersonal},'Retry personal planner'));}
  };
  day.addEventListener('change',loadPersonal);
  await Promise.all([refresh(),loadHabits(),loadReview(),loadReset(),loadPersonal()]);

}

// --- Routing ----------------------------------------------------------------

let pageRefresh = null;

function route() {
  pageRefresh = null;
  renderChrome();
  const [path, query = ''] = location.hash.slice(1).split('?');
  const [tab, section] = path.split('/');
  if (!tab || tab === 'today') renderTodayPage();
  else if (tab === 'family') renderFamilyPage();
  else if (tab === 'life') renderLifestylePage();
  else if (tab === 'lifestyle') renderLifestylePage();
  else if (tab === 'chores') renderChoresPage();
  else if (tab === 'lists') renderListsPage(clear(main), app).then((refresh) => (pageRefresh = refresh));
  else if (tab === 'meals') renderMealsPage(clear(main), app).then((refresh) => (pageRefresh = refresh));
  else if (tab === 'settings') renderSettings(clear(main), app, section, new URLSearchParams(query));
  else renderCalendarPage();
}

registerServiceWorker();

async function boot() {
  let status;
  try {
    status = await get('/auth/status');
  } catch (err) {
    main.textContent = err.message;
    return;
  }
  if (!status.user) {
    location.href = '/login';
    return;
  }
  state.user = status.user;
  state.mailEnabled = status.mailEnabled;
  await app.reload();
  window.addEventListener('hashchange', route);
  onInstallAvailabilityChange(() => renderChrome());
  maybeShowIosHint();
  route();

  // Keep the page fresh when it is left open or revisited.
  setInterval(() => pageRefresh?.(), 2 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pageRefresh?.();
  });
}

boot();
