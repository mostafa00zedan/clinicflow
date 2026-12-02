/* Staff dashboard: appointments, schedule board, demo reminder queue, settings. */
(function () {
  const { h, $, $$, icon } = CF.ui;
  const T = CF.time;
  const S = CF.slots;

  const TABS = [
    { id: 'appointments', label: 'Appointments', icon: 'calendar' },
    { id: 'board', label: 'Schedule board', icon: 'clock' },
    { id: 'reminders', label: 'Reminder queue', icon: 'message' },
    { id: 'settings', label: 'Settings', icon: 'shield' }
  ];
  const STATUS_FILTERS = [
    ['', 'All statuses'], ['action', 'Needs action'], ['booked', 'Booked (pending + confirmed)'],
    ['pending', 'Pending approval'], ['confirmed', 'Confirmed'], ['completed', 'Completed'], ['cancelled', 'Cancelled']
  ];

  let state;
  const ui = {
    tab: 'appointments',
    filters: { date: '', doctorId: '', status: '', q: '' },
    boardDate: null,
    settingsDirty: false,
    serviceDraft: null,
    serviceErrors: {},
    doctorErrors: {},
    doctorDrafts: {},
    openDoctor: null,
    entering: true,   // play the entrance animation on the next render
    flashId: null,    // highlight this appointment after it changes
    ink: null         // last tab-indicator position, so it can slide
  };

  const lk = () => CF.store.lookup(state);
  const now = () => CF.store.now(state);
  const today = () => now().date;
  const needsAction = (a) => (a.status === 'pending' || !!a.request) && !CF.store.isPast(state, a);

  /* =============== Header & tabs =============== */

  function renderHead() {
    const n = now();
    $('#staff-clinic').textContent = `${state.clinic.name} · ${T.fmtDateLong(n.date)}`;
    $('#staff-title').textContent = TABS.find((t) => t.id === ui.tab).label;
    $('#staff-meta').innerHTML = `
      <span class="chip">${icon('clock')}<span>Clinic time <strong class="tnum">${h(T.fmtTime(T.toHHMM(n.minutes)))}</strong> · ${h(state.settings.timezone)}</span></span>
      <button type="button" class="chip" data-action="goto-settings" aria-label="Booking mode: ${state.settings.autoConfirm ? 'automatic confirmation' : 'staff approval'}. Change in settings">
        ${icon(state.settings.autoConfirm ? 'check' : 'user')}${state.settings.autoConfirm ? 'Auto-confirm on' : 'Staff approval on'}
      </button>`;
  }

  function renderTabs() {
    const action = state.appointments.filter(needsAction).length;
    const queued = state.reminders.filter((r) => r.status === 'queued').length;
    const counts = { appointments: action ? { n: action, alert: true, label: 'need action' } : null, reminders: queued ? { n: queued, label: 'queued' } : null };
    $('#tabs').innerHTML = TABS.map((t) => {
      const c = counts[t.id];
      return `<button type="button" role="tab" id="tab-${t.id}" aria-controls="panel-${t.id}" aria-selected="${ui.tab === t.id}" tabindex="${ui.tab === t.id ? 0 : -1}" class="tab">
        ${icon(t.icon)}${h(t.label)}${c ? `<span class="tab-count ${c.alert ? 'tab-count--alert' : ''} tnum"><span class="sr-only">, </span>${c.n}<span class="sr-only"> ${c.label}</span></span>` : ''}
      </button>`;
    }).join('');
    TABS.forEach((t) => { $(`#panel-${t.id}`).hidden = t.id !== ui.tab; });
    moveInk();
  }

  // One underline that slides between tabs instead of jumping
  function moveInk() {
    const tabs = $('#tabs');
    const sel = $(`#tab-${ui.tab}`);
    if (!sel) return;
    const ink = document.createElement('span');
    ink.className = 'tab-ink';
    ink.setAttribute('aria-hidden', 'true');
    tabs.appendChild(ink);
    tabs.classList.add('has-ink');
    const to = { x: sel.offsetLeft + 10, w: Math.max(1, sel.offsetWidth - 20) };
    ink.style.width = `${to.w}px`;
    // FLIP: start where the previous underline was (position + relative width), then glide to the new tab
    if (ui.ink && !CF.motion.reduced()) {
      ink.style.transition = 'none';
      ink.style.transform = `translateX(${ui.ink.x}px) scaleX(${ui.ink.w / to.w})`;
      void ink.offsetWidth;
      ink.style.transition = '';
    }
    ink.style.transform = `translateX(${to.x}px)`;
    ui.ink = to;
  }

  function setTab(id, focusPanel) {
    if (id !== ui.tab) ui.entering = true;
    ui.tab = id;
    history.replaceState(null, '', `#${id}`);
    renderAll(true);
    if (focusPanel) $(`#tab-${id}`).focus();
  }

  /* =============== Appointments =============== */

  function stats() {
    const n = now();
    const upcoming = (a) => !CF.store.isPast(state, a);
    const all = state.appointments;
    return [
      { key: 'booked', label: 'Booked', value: all.filter((a) => S.BLOCKING.includes(a.status) && upcoming(a)).length, sub: `${all.filter((a) => S.BLOCKING.includes(a.status) && a.date === n.date).length} today` },
      { key: 'action', label: 'Needs action', value: all.filter(needsAction).length, sub: 'Approvals & patient requests' },
      { key: 'completed', label: 'Completed', value: all.filter((a) => a.status === 'completed').length, sub: 'All time in this demo' },
      { key: 'cancelled', label: 'Cancelled', value: all.filter((a) => a.status === 'cancelled').length, sub: 'All time in this demo' }
    ];
  }

  function matches(a) {
    const f = ui.filters;
    if (f.doctorId && a.doctorId !== f.doctorId) return false;
    if (f.status === 'action' && !needsAction(a)) return false;
    if (f.status === 'booked' && !S.BLOCKING.includes(a.status)) return false;
    if (f.status && !['action', 'booked'].includes(f.status) && a.status !== f.status) return false;
    if (f.q) {
      const q = f.q.toLowerCase().replace(/\s+/g, '');
      const hay = `${a.patientName}${a.phone}${a.ref}`.toLowerCase().replace(/\s+/g, '');
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  const sortByTime = (a, b) => T.key(a.date, a.time).localeCompare(T.key(b.date, b.time));

  function actionsFor(a, compact) {
    const btn = (action, label, cls, ico) => `<button type="button" class="btn btn--xs ${cls}" data-action="${action}" data-id="${h(a.id)}">${ico ? icon(ico) : ''}${h(label)}<span class="sr-only"> for ${h(a.patientName)}, ${h(T.fmtTime(a.time))}</span></button>`;
    const out = [];
    const past = CF.store.isPast(state, a);
    if (a.request && a.request.type === 'cancel' && S.BLOCKING.includes(a.status)) {
      out.push(btn('cancel', 'Approve cancellation', 'btn--danger', 'x'));
      out.push(btn('dismiss', 'Keep booking', 'btn--ghost'));
      return out.join('');
    }
    if (a.request && a.request.type === 'reschedule' && S.BLOCKING.includes(a.status)) {
      out.push(btn('reschedule', 'Reschedule…', 'btn--primary', 'repeat'));
      out.push(btn('dismiss', 'Dismiss request', 'btn--ghost'));
      return out.join('');
    }
    if (a.status === 'pending') {
      if (!past) out.push(btn('confirm', 'Confirm', 'btn--primary', 'check'));
      out.push(btn('reschedule', 'Reschedule', 'btn--ghost'));
      out.push(btn('cancel', 'Cancel', 'btn--ghost btn--danger-text'));
    } else if (a.status === 'confirmed') {
      if (a.date <= today()) out.push(btn('complete', 'Mark completed', 'btn--secondary', 'check'));
      if (!past) out.push(btn('reschedule', 'Reschedule', 'btn--ghost'));
      out.push(btn('cancel', 'Cancel', 'btn--ghost btn--danger-text'));
    } else if (!compact) {
      out.push(btn('details', 'Details', 'btn--ghost'));
    }
    return out.join('');
  }

  function apptRow(a) {
    const s = lk().service(a.serviceId);
    const d = lk().doctor(a.doctorId);
    const dim = a.status === 'cancelled' || a.status === 'completed';
    const end = T.toHHMM(T.toMin(a.time) + a.duration);
    let req = '';
    if (a.request) {
      req = a.request.type === 'reschedule' && a.request.preferredDate
        ? `Prefers ${T.fmtDate(a.request.preferredDate)}, ${T.fmtTime(a.request.preferredTime)}`
        : a.request.reason ? `Reason: ${a.request.reason}` : '';
    }
    return `<li class="appt ${dim ? 'is-dim' : ''} ${a.request ? 'has-request' : ''}" data-id="${h(a.id)}">
      <div class="appt-time tnum"><strong>${h(T.fmtTime(a.time))}</strong><span>to ${h(T.fmtTime(end))}</span></div>
      <div class="appt-main">
        <div class="appt-top">
          <button type="button" class="appt-name" data-action="details" data-id="${h(a.id)}">${h(a.patientName)}</button>
          ${CF.ui.statusBadge(a.status)}${CF.ui.requestBadge(a.request)}
        </div>
        <div class="appt-sub">
          <span>${CF.ui.serviceIcon(a.serviceId)}${h(s ? s.name : 'Service removed')}</span>
          <span>${icon('user')}${h(d ? d.name : 'Doctor removed')}</span>
          <span class="tnum" dir="ltr">${icon('phone')}${h(a.phone)}</span>
          <span class="appt-ref">${h(a.ref)}</span>
        </div>
        ${req ? `<p class="appt-request">${h(req)}</p>` : ''}
      </div>
      <div class="appt-actions">${actionsFor(a)}</div>
    </li>`;
  }

  function listOrEmpty(items, emptyTitle, emptyAction) {
    if (!items.length) {
      return `<div class="empty empty--soft">
        <span class="empty-icon">${icon('calendar')}</span>
        <p class="empty-title">${h(emptyTitle)}</p>
        ${emptyAction || ''}
      </div>`;
    }
    return `<ul class="appt-list">${items.map(apptRow).join('')}</ul>`;
  }

  function groupedByDate(items) {
    const groups = {};
    items.forEach((a) => { (groups[a.date] = groups[a.date] || []).push(a); });
    return Object.keys(groups).sort().map((date) => `
      <h3 class="date-group-title">${date === T.addDays(today(), 1) ? `${h(CF.t('common.tomorrow'))} · ` : ''}${h(T.fmtDate(date, { weekday: 'long' }))}</h3>
      <ul class="appt-list">${groups[date].map(apptRow).join('')}</ul>`).join('');
  }

  function renderAppointments() {
    const f = ui.filters;
    const td = today();
    const filtersActive = f.date || f.doctorId || f.status || f.q;
    const items = state.appointments.filter(matches).sort(sortByTime);
    const clear = filtersActive ? '<button type="button" class="btn btn--secondary" data-action="clear-filters">Clear filters</button>' : '';

    let lists;
    if (f.date) {
      const day = items.filter((a) => a.date === f.date);
      lists = `<section class="day-section" aria-labelledby="sec-day">
        <div class="section-head"><h2 class="section-title" id="sec-day">${h(T.fmtDateLong(f.date))} <span class="muted tnum">${day.length}</span></h2></div>
        ${listOrEmpty(day, 'No appointments match on this date', clear)}
      </section>`;
    } else {
      const todays = items.filter((a) => a.date === td);
      const upcoming = items.filter((a) => a.date > td);
      const recent = items.filter((a) => a.date < td && a.date >= T.addDays(td, -14)).reverse();
      lists = `
        <section class="day-section" aria-labelledby="sec-today">
          <div class="section-head">
            <h2 class="section-title" id="sec-today">Today <span class="muted tnum">${todays.length} appointment${todays.length === 1 ? '' : 's'}</span></h2>
          </div>
          ${listOrEmpty(todays, filtersActive ? 'Nothing today matches these filters' : 'No appointments today', filtersActive ? clear : '<a class="btn btn--secondary" href="index.html">Open the booking page</a>')}
        </section>
        <section class="day-section" aria-labelledby="sec-upcoming">
          <div class="section-head"><h2 class="section-title" id="sec-upcoming">Upcoming <span class="muted tnum">${upcoming.length}</span></h2></div>
          ${upcoming.length ? groupedByDate(upcoming) : listOrEmpty([], filtersActive ? 'No upcoming appointments match' : 'No upcoming appointments yet', clear)}
        </section>
        ${recent.length ? `<details class="day-section history">
          <summary>Past 14 days <span class="muted tnum">(${recent.length})</span></summary>
          <ul class="appt-list">${recent.map(apptRow).join('')}</ul>
        </details>` : ''}`;
    }

    const doctors = state.doctors;
    $('#panel-appointments').innerHTML = `
      <div class="stats" role="group" aria-label="Summary — select a card to filter">
        ${stats().map((s) => `
          <button type="button" class="stat stat--${s.key}" data-action="stat" data-status="${s.key}" aria-pressed="${f.status === s.key}">
            <span class="stat-label"><span class="badge-dot" aria-hidden="true"></span>${h(s.label)}</span>
            <span class="stat-value tnum">${s.value}</span>
            <span class="stat-sub">${h(s.sub)}</span>
          </button>`).join('')}
      </div>
      <form class="filters" id="filters" role="search" aria-label="Filter appointments">
        <div class="field f-search">
          <label class="field-label" for="flt-q">Search</label>
          <div class="input-wrap"><span class="input-icon" aria-hidden="true">${icon('search')}</span>
          <input id="flt-q" name="q" class="input input--sm" type="search" placeholder="Name, phone or reference" value="${h(f.q)}" autocomplete="off"></div>
        </div>
        <div class="field">
          <label class="field-label" for="flt-date">Date</label>
          <input id="flt-date" name="date" class="input input--sm" type="date" value="${h(f.date)}">
        </div>
        <div class="field">
          <label class="field-label" for="flt-doctor">Doctor</label>
          <select id="flt-doctor" name="doctorId" class="input input--sm">
            <option value="">All doctors</option>
            ${doctors.map((d) => `<option value="${h(d.id)}" ${f.doctorId === d.id ? 'selected' : ''}>${h(d.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="flt-status">Status</label>
          <select id="flt-status" name="status" class="input input--sm">
            ${STATUS_FILTERS.map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${h(l)}</option>`).join('')}
          </select>
        </div>
        <div class="f-actions">
          <span class="small muted" aria-live="polite">${items.length} match${items.length === 1 ? '' : 'es'}</span>
          ${filtersActive ? '<button type="button" class="btn btn--link" data-action="clear-filters">Clear</button>' : ''}
        </div>
      </form>
      ${lists}`;
  }

  /* =============== Schedule board =============== */

  function renderBoard() {
    const date = ui.boardDate || today();
    const hours = state.clinic.hours[T.weekday(date)];
    const doctors = state.doctors.filter((d) => d.active);
    const nav = `
      <div class="board-toolbar">
        <div class="board-nav">
          <button type="button" class="icon-btn" data-action="board-prev" aria-label="Previous day">${icon('arrowLeft')}</button>
          <label class="sr-only" for="board-date">Board date</label>
          <input id="board-date" type="date" class="input input--sm" value="${h(date)}">
          <button type="button" class="icon-btn" data-action="board-next" aria-label="Next day">${icon('arrowRight')}</button>
          ${date !== today() ? '<button type="button" class="btn btn--ghost btn--sm" data-action="board-today">Today</button>' : ''}
        </div>
        <div class="board-legend" aria-hidden="true">
          <span><i class="lg lg--free"></i>Available</span><span><i class="lg lg--off"></i>Not working</span>
          <span><i class="lg lg--confirmed"></i>Confirmed</span><span><i class="lg lg--pending"></i>Pending</span><span><i class="lg lg--completed"></i>Completed</span>
        </div>
      </div>`;

    if (!hours) {
      $('#panel-board').innerHTML = `${nav}
        <div class="empty empty--soft">
          <span class="empty-icon">${icon('moon')}</span>
          <p class="empty-title">The clinic is closed on ${h(T.fmtWeekdayName(T.weekday(date)))}s</p>
          <button type="button" class="btn btn--secondary" data-action="board-next">Go to next day</button>
        </div>`;
      return;
    }

    const start = Math.floor(T.toMin(hours.open) / 60) * 60;
    const end = Math.ceil(T.toMin(hours.close) / 60) * 60;
    const pct = (m) => `${(((m - start) / (end - start)) * 100).toFixed(3)}%`;
    const width = (m) => `${((m / (end - start)) * 100).toFixed(3)}%`;
    const n = now();
    const nowLine = date === n.date && n.minutes >= start && n.minutes <= end ? `<span class="board-now" style="inset-inline-start:${pct(n.minutes)}" aria-hidden="true"></span>` : '';

    const ticks = [];
    for (let m = start; m < end; m += 60) ticks.push(`<span class="tick tnum" style="inset-inline-start:${pct(m)}">${h(T.fmtTime(T.toHHMM(m)).replace(':00', ''))}</span>`);

    const rows = doctors.map((d) => {
      const win = S.windowFor(state, d, date);
      const appts = state.appointments.filter((a) => a.doctorId === d.id && a.date === date && a.status !== 'cancelled').sort(sortByTime);
      const blocks = appts.map((a) => {
        const s = T.toMin(a.time);
        return `<button type="button" class="block block--${a.status} ${a.request ? 'block--request' : ''}" style="inset-inline-start:${pct(s)};width:${width(a.duration)}"
          data-action="details" data-id="${h(a.id)}" aria-label="${h(`${T.fmtTime(a.time)}, ${a.patientName}, ${CF.t(`status.${a.status}`)}${a.request ? `, ${CF.t(`request.${a.request.type}`)}` : ''}`)}">
          <strong>${h(a.patientName)}</strong><span class="tnum">${h(T.fmtTime(a.time))}</span></button>`;
      }).join('');
      const booked = appts.filter((a) => S.BLOCKING.includes(a.status)).length;
      return `<div class="board-row">
        <div class="board-doc">${CF.ui.avatar(d, 'sm')}<div><strong>${h(d.name)}</strong><span>${win ? `${h(T.fmtTime(T.toHHMM(win.start)))}–${h(T.fmtTime(T.toHHMM(win.end)))} · ${booked} booked` : 'Not working'}</span></div></div>
        <div class="board-track">
          ${win ? `<span class="board-free" style="inset-inline-start:${pct(win.start)};width:${width(win.end - win.start)}" aria-hidden="true"></span>` : ''}
          ${blocks}${nowLine}
        </div>
      </div>`;
    }).join('');

    $('#panel-board').innerHTML = `${nav}
      <div class="board" role="region" aria-label="Schedule for ${h(T.fmtDateLong(date))}" tabindex="0">
        <div class="board-inner">
          <div class="board-row board-axis"><div class="board-doc">${h(CF.ui.relativeDay(date, today()))}</div><div class="board-track">${ticks.join('')}</div></div>
          ${rows || ''}
        </div>
      </div>
      ${doctors.length ? '' : '<p class="muted">No active doctors. Add one in Settings.</p>'}
      <p class="hint">${icon('info')}Select an appointment to see details and update it. Cancelled appointments are hidden here.</p>`;
  }

  /* =============== Reminder queue =============== */

  function renderReminders() {
    const list = state.reminders.slice().sort((a, b) => {
      if (a.status !== b.status) return a.status === 'queued' ? -1 : 1;
      return a.sendAt.localeCompare(b.sendAt);
    });
    const queued = list.filter((r) => r.status === 'queued').length;
    $('#panel-reminders').innerHTML = `
      <div class="card outbox-banner callout--demo">
        ${icon('plugOff')}
        <div>
          <p><strong>Not connected — nothing is ever sent.</strong></p>
          <p class="small">This queue shows the WhatsApp/SMS messages a live system <em>would</em> send. The prototype has no messaging integration and makes no network requests. Messages never include clinical details.</p>
        </div>
      </div>
      <div class="section-head">
        <h2 class="section-title">Demo outbox <span class="muted tnum">${queued} queued · ${list.length - queued} withdrawn</span></h2>
        ${list.length ? '<button type="button" class="btn btn--ghost btn--sm" data-action="clear-reminders">Clear queue</button>' : ''}
      </div>
      ${list.length ? `<div class="outbox">${list.map((r) => {
        const [d, t] = r.sendAt.split(' ');
        return `<article class="msg ${r.status === 'withdrawn' ? 'is-withdrawn' : ''}">
          <div class="msg-head"><span><strong>${h(r.label)}</strong> · ${h(r.channel)}</span><span class="tnum" dir="ltr">To ${h(CF.ui.maskPhone(r.to))}</span></div>
          <p class="msg-bubble">${h(r.text)}</p>
          <div class="msg-foot">
            <span class="tnum">Scheduled ${h(CF.ui.relativeDay(d, today()))}, ${h(T.fmtTime(t))} · ${h(r.ref)}</span>
            <span class="stamp">${icon(r.status === 'withdrawn' ? 'x' : 'plugOff')}${h(CF.t(r.status === 'withdrawn' ? 'reminder.cancelled' : 'reminder.notConnected'))}</span>
          </div>
        </article>`;
      }).join('')}</div>` : `
        <div class="empty empty--soft">
          <span class="empty-icon">${icon('inbox')}</span>
          <p class="empty-title">The demo outbox is empty</p>
          <p class="muted">Make a booking to see which reminders would be queued.</p>
          <a class="btn btn--secondary" href="index.html">Open the booking page</a>
        </div>`}`;
  }

  /* =============== Settings =============== */

  function renderSettings() {
    if (!ui.serviceDraft) ui.serviceDraft = JSON.parse(JSON.stringify(state.services));
    const s = state.settings;
    const tzOptions = CF.config.TIMEZONE_OPTIONS.includes(s.timezone) ? CF.config.TIMEZONE_OPTIONS : [s.timezone].concat(CF.config.TIMEZONE_OPTIONS);
    $('#panel-settings').innerHTML = `
      <div class="settings-grid">
        <div class="settings-col">
          <section class="card panel" aria-labelledby="set-mode">
            <div class="panel-head"><h2 class="card-title" id="set-mode">Booking mode</h2><p>Decide what happens when a patient books online.</p></div>
            <fieldset class="field field--loose">
              <legend class="sr-only">Booking mode</legend>
              <label class="mode-option"><input type="radio" name="mode" value="auto" ${s.autoConfirm ? 'checked' : ''}><span><strong>Automatic confirmation</strong><span>Bookings are confirmed instantly.</span></span></label>
              <label class="mode-option"><input type="radio" name="mode" value="approval" ${s.autoConfirm ? '' : 'checked'}><span><strong>Staff approval</strong><span>Bookings arrive as “Pending” until staff confirm them. The slot is held meanwhile.</span></span></label>
            </fieldset>
          </section>
          <section class="card panel" aria-labelledby="set-tz">
            <div class="panel-head"><h2 class="card-title" id="set-tz">Clinic timezone</h2><p>Used for “today”, available times and reminders.</p></div>
            <div class="field">
              <label class="field-label" for="tz">Timezone</label>
              <select id="tz" class="input">${tzOptions.map((z) => `<option ${z === s.timezone ? 'selected' : ''}>${h(z)}</option>`).join('')}</select>
            </div>
          </section>
          <section class="card panel" aria-labelledby="set-hours">
            <div class="panel-head"><h2 class="card-title" id="set-hours">Clinic opening hours</h2><p>Doctors’ availability must fit inside these hours.</p></div>
            <dl class="hours">${CF.ui.hoursRows(state, T.weekday(today()))}</dl>
          </section>
          <section class="card panel" aria-labelledby="set-reset">
            <div class="panel-head"><h2 class="card-title" id="set-reset">Demo data</h2><p>Restore the sample clinic, bookings and reminders.</p></div>
            <div><button type="button" class="btn btn--ghost btn--danger-text" data-action="reset-demo">${icon('refresh')}Reset demo data</button></div>
          </section>
        </div>
        <div class="settings-col">
          ${servicesEditor()}
          ${doctorsEditor()}
        </div>
      </div>`;
  }

  function servicesEditor() {
    const used = new Set(state.appointments.map((a) => a.serviceId));
    return `<section class="card panel" aria-labelledby="set-svc">
      <div class="panel-head"><h2 class="card-title" id="set-svc">Services &amp; appointment length</h2><p>Changing a duration affects new bookings only. Inactive services are hidden from patients.</p></div>
      <form id="svc-form" class="svc-table" novalidate>
        ${ui.serviceDraft.map((s, i) => {
          const err = ui.serviceErrors[i];
          return `<div class="svc-row ${s.active ? '' : 'is-inactive'}" data-index="${i}">
            <div class="field f-name ${err ? 'has-error' : ''}">
              <label class="field-label" for="svc-name-${i}">Name</label>
              <input id="svc-name-${i}" class="input input--sm" data-field="name" value="${h(s.name)}" maxlength="60" aria-invalid="${err ? 'true' : 'false'}" aria-describedby="svc-err-${i}">
              <p class="field-error" id="svc-err-${i}" ${err ? '' : 'hidden'}>${icon('alert')}${h(err || '')}</p>
            </div>
            <div class="field f-desc">
              <label class="field-label" for="svc-desc-${i}">Short description</label>
              <input id="svc-desc-${i}" class="input input--sm" data-field="description" value="${h(s.description)}" maxlength="120">
            </div>
            <div class="field">
              <label class="field-label" for="svc-dur-${i}">Duration</label>
              <select id="svc-dur-${i}" class="input input--sm" data-field="duration">
                ${CF.config.DURATION_OPTIONS.map((m) => `<option value="${m}" ${m === s.duration ? 'selected' : ''}>${m} min</option>`).join('')}
              </select>
            </div>
            <div class="svc-row-actions">
              <label class="toggle"><input type="checkbox" data-field="active" ${s.active ? 'checked' : ''}>Active</label>
              ${used.has(s.id) ? '' : `<button type="button" class="icon-btn" data-action="svc-remove" data-index="${i}" aria-label="Remove ${h(s.name || 'new service')}">${icon('x')}</button>`}
            </div>
          </div>`;
        }).join('')}
        <div class="panel-actions">
          <button type="button" class="btn btn--ghost btn--sm" data-action="svc-add">${icon('plus')}Add service</button>
          <button type="submit" class="btn btn--primary btn--sm">Save services</button>
        </div>
      </form>
    </section>`;
  }

  function doctorsEditor() {
    const docs = state.doctors;
    if (!ui.openDoctor && docs.length) ui.openDoctor = docs[0].id;
    return `<section class="card panel" aria-labelledby="set-doc">
      <div class="panel-head"><h2 class="card-title" id="set-doc">Doctors &amp; weekly availability</h2><p>Patients only see times inside a doctor’s hours and the clinic’s opening hours.</p></div>
      ${docs.map(doctorForm).join('')}
      <div><button type="button" class="btn btn--ghost btn--sm" data-action="doc-add">${icon('plus')}Add doctor</button></div>
    </section>`;
  }

  function doctorForm(saved) {
    const d = ui.doctorDrafts[saved.id] || saved;
    const errs = ui.doctorErrors[d.id] || {};
    const order = [6, 0, 1, 2, 3, 4, 5];
    return `<details class="doc-editor" data-doctor="${h(d.id)}" ${ui.openDoctor === d.id ? 'open' : ''}>
      <summary class="doc-editor-head">${CF.ui.avatar(d)}<span><strong>${h(d.name || 'New doctor')}</strong> <span class="muted small">· ${h(d.specialty || 'Specialty')}${d.active ? '' : ' · inactive'}</span></span></summary>
      <form class="doc-form stack" data-doctor="${h(d.id)}" novalidate>
        <div class="field-row">
          <div class="field ${errs.name ? 'has-error' : ''}">
            <label class="field-label" for="dn-${h(d.id)}">Name</label>
            <input id="dn-${h(d.id)}" name="name" class="input input--sm" value="${h(d.name)}" maxlength="60" aria-invalid="${errs.name ? 'true' : 'false'}" aria-describedby="dn-err-${h(d.id)}">
            <p class="field-error" id="dn-err-${h(d.id)}" ${errs.name ? '' : 'hidden'}>${icon('alert')}${h(errs.name || '')}</p>
          </div>
          <div class="field">
            <label class="field-label" for="ds-${h(d.id)}">Specialty</label>
            <input id="ds-${h(d.id)}" name="specialty" class="input input--sm" value="${h(d.specialty)}" maxlength="60">
          </div>
        </div>
        <fieldset class="field">
          <legend class="field-label">Services offered</legend>
          <div class="svc-checks">${state.services.map((s) => `<label class="check-pill"><input type="checkbox" name="services" value="${h(s.id)}" ${d.serviceIds.includes(s.id) ? 'checked' : ''}>${h(s.name)}</label>`).join('')}</div>
          ${errs.services ? `<p class="field-error">${icon('alert')}${h(errs.services)}</p>` : ''}
        </fieldset>
        <fieldset class="field">
          <legend class="field-label">Weekly availability</legend>
          <div class="week">${order.map((dow) => {
            const clinic = state.clinic.hours[dow];
            const a = d.availability[dow];
            const dayName = T.fmtWeekdayName(dow);
            const err = errs[`day${dow}`];
            return `<div class="week-row">
              <label class="toggle"><input type="checkbox" name="on-${dow}" ${a && clinic ? 'checked' : ''} ${clinic ? '' : 'disabled'}>${h(dayName)}</label>
              ${clinic ? `<div>
                <div class="week-times">
                  <label class="sr-only" for="st-${h(d.id)}-${dow}">${h(dayName)} start</label>
                  <input type="time" step="900" id="st-${h(d.id)}-${dow}" name="start-${dow}" class="input input--sm tnum" value="${h(a ? a.start : clinic.open)}" ${a ? '' : 'disabled'} aria-invalid="${err ? 'true' : 'false'}">
                  <span aria-hidden="true">–</span>
                  <label class="sr-only" for="en-${h(d.id)}-${dow}">${h(dayName)} end</label>
                  <input type="time" step="900" id="en-${h(d.id)}-${dow}" name="end-${dow}" class="input input--sm tnum" value="${h(a ? a.end : clinic.close)}" ${a ? '' : 'disabled'} aria-invalid="${err ? 'true' : 'false'}">
                </div>
                ${err ? `<p class="field-error">${icon('alert')}${h(err)}</p>` : ''}
              </div>` : '<span class="closed-note">Clinic closed</span>'}
            </div>`;
          }).join('')}</div>
        </fieldset>
        <div class="panel-actions">
          <label class="toggle"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}>Accepting bookings</label>
          <button type="submit" class="btn btn--primary btn--sm">Save ${h(d.name ? d.name.split(' ').slice(0, 2).join(' ') : 'doctor')}</button>
        </div>
      </form>
    </details>`;
  }

  function saveDoctorForm(form) {
    const id = form.dataset.doctor;
    const existing = state.doctors.find((d) => d.id === id);
    const fd = new FormData(form);
    const errs = {};
    const name = String(fd.get('name') || '').trim();
    if (name.length < 3) errs.name = 'Enter the doctor’s name.';
    const serviceIds = fd.getAll('services');
    if (!serviceIds.length) errs.services = 'Choose at least one service.';
    const availability = {};
    for (let dow = 0; dow < 7; dow++) {
      const clinic = state.clinic.hours[dow];
      if (!clinic || !fd.get(`on-${dow}`)) { availability[dow] = null; continue; }
      const start = fd.get(`start-${dow}`);
      const end = fd.get(`end-${dow}`);
      if (!start || !end || T.toMin(end) <= T.toMin(start)) errs[`day${dow}`] = 'End time must be after start time.';
      else if (T.toMin(start) < T.toMin(clinic.open) || T.toMin(end) > T.toMin(clinic.close)) {
        errs[`day${dow}`] = `Must be within clinic hours (${T.fmtTime(clinic.open)} – ${T.fmtTime(clinic.close)}).`;
      }
      availability[dow] = { start, end };
    }
    const initials = name.replace(/^Dr\.?\s*/i, '').split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || '+';
    const doctor = Object.assign({}, existing, {
      id, name, specialty: String(fd.get('specialty') || '').trim(), initials,
      tone: existing && existing.name ? existing.tone : (state.doctors.length % 4) + 1,
      serviceIds, availability, active: !!fd.get('active')
    });
    ui.doctorErrors[id] = errs;
    ui.openDoctor = id;
    if (Object.keys(errs).length) {
      ui.doctorDrafts[id] = doctor; // re-render with what the user typed, not the saved values
      renderSettings();
      const firstInput = $(`form[data-doctor="${id}"] [aria-invalid="true"]`);
      const firstErr = $(`form[data-doctor="${id}"] .field-error:not([hidden])`);
      if (firstInput) firstInput.focus();
      else if (firstErr) firstErr.scrollIntoView({ block: 'center' });
      CF.ui.toast('Please fix the highlighted fields.', 'error');
      return;
    }
    delete ui.doctorDrafts[id];
    CF.store.saveDoctor(doctor);
    ui.settingsDirty = false;
    renderAll();
    CF.ui.toast(`${name} saved. Patients now see the updated times.`);
  }

  function saveServicesForm() {
    const errs = {};
    const names = new Set();
    ui.serviceDraft.forEach((s, i) => {
      s.name = s.name.trim();
      if (s.name.length < 3) errs[i] = 'Enter a service name.';
      else if (names.has(s.name.toLowerCase())) errs[i] = 'Another service already has this name.';
      names.add(s.name.toLowerCase());
    });
    ui.serviceErrors = errs;
    if (Object.keys(errs).length) {
      renderSettings();
      const first = $('#svc-form [aria-invalid="true"]');
      if (first) first.focus();
      return;
    }
    CF.store.saveServices(JSON.parse(JSON.stringify(ui.serviceDraft)));
    ui.serviceDraft = null;
    ui.settingsDirty = false;
    renderAll();
    CF.ui.toast('Services saved');
  }

  /* =============== Dialogs =============== */

  const openDialog = CF.ui.openDialog;

  function detailsDialog(id) {
    const a = state.appointments.find((x) => x.id === id);
    if (!a) return;
    const s = lk().service(a.serviceId);
    const doc = lk().doctor(a.doctorId);
    const d = openDialog(`
      <div class="dialog-body">
        <div class="dialog-head">
          <div><p class="appt-ref">${h(a.ref)}</p><h2 class="dialog-title" id="dd-title">${h(a.patientName)}</h2></div>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
        </div>
        <div class="manage-badges">${CF.ui.statusBadge(a.status)}${CF.ui.requestBadge(a.request)}</div>
        <dl class="summary">
          <div class="summary-row"><dt>When</dt><dd class="tnum">${h(T.fmtDateLong(a.date))}, ${h(T.fmtTime(a.time))} (${a.duration} min)</dd></div>
          <div class="summary-row"><dt>Service</dt><dd>${h(s ? s.name : '—')}</dd></div>
          <div class="summary-row"><dt>Doctor</dt><dd>${h(doc ? doc.name : '—')}</dd></div>
          <div class="summary-row"><dt>Mobile</dt><dd class="tnum" dir="ltr">${h(a.phone)}</dd></div>
          <div class="summary-row"><dt>Consent</dt><dd>${a.consentAt ? `Given ${h(T.fmtInstant(a.consentAt, state.settings.timezone))}` : '—'}</dd></div>
        </dl>
        ${a.request ? `<div class="callout callout--info">${icon('info')}<p><strong>${h(CF.t(`request.${a.request.type}`))}</strong>${a.request.reason ? ` · ${h(a.request.reason)}` : ''}${a.request.preferredDate ? ` · prefers ${h(T.fmtDate(a.request.preferredDate))}, ${h(T.fmtTime(a.request.preferredTime))}` : ''}</p></div>` : ''}
        <details class="history" open>
          <summary>Activity</summary>
          <ol>${(a.history || []).slice().reverse().map((x) => `<li><span class="tnum muted small">${h(T.fmtInstant(x.at, state.settings.timezone))}</span> ${h(x.action)}</li>`).join('')}</ol>
        </details>
        <div class="dialog-actions">${actionsFor(a, true) || '<button type="button" class="btn btn--ghost" data-close>Close</button>'}</div>
      </div>`, 'dd-title');
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { CF.ui.closeDialog(d); return; }
      const btn = e.target.closest('[data-action]');
      if (btn) { CF.ui.closeDialog(d); handleAction(btn.dataset.action, btn.dataset.id); }
    });
  }

  function rescheduleDialog(id) {
    const a = state.appointments.find((x) => x.id === id);
    if (!a) return;
    const service = lk().service(a.serviceId);
    const pref = a.request && a.request.type === 'reschedule' && a.request.preferredDate ? a.request : null;
    const draft = { doctorId: a.doctorId, date: pref ? pref.preferredDate : (a.date >= today() ? a.date : today()), time: pref ? pref.preferredTime : null, error: '' };

    const d = openDialog('<div class="dialog-body" id="rs-body"></div>', 'rs-title');
    const body = $('#rs-body', d);

    function draw(focusId) {
      const doctors = state.doctors.filter((x) => x.active && x.serviceIds.includes(a.serviceId));
      const slots = S.forDay(state, { doctorId: draft.doctorId, serviceId: a.serviceId, date: draft.date, excludeId: a.id });
      if (draft.time && !slots.includes(draft.time)) draft.time = null;
      const next = slots.length ? null : S.earliest(state, { doctorId: draft.doctorId, serviceId: a.serviceId, excludeId: a.id });
      body.innerHTML = `
        <div class="dialog-head">
          <div><p class="appt-ref">${h(a.ref)} · ${h(service ? service.name : '')}</p><h2 class="dialog-title" id="rs-title">Reschedule ${h(a.patientName)}</h2></div>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
        </div>
        <p class="small muted">Currently ${h(T.fmtDateLong(a.date))} at ${h(T.fmtTime(a.time))}.${pref ? ` Patient prefers <strong>${h(T.fmtDate(pref.preferredDate))}, ${h(T.fmtTime(pref.preferredTime))}</strong>.` : ''}</p>
        <form id="rs-form" class="stack" novalidate>
          <div class="field-row">
            <div class="field">
              <label class="field-label" for="rs-doc">Doctor</label>
              <select id="rs-doc" class="input">${doctors.map((x) => `<option value="${h(x.id)}" ${x.id === draft.doctorId ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label class="field-label" for="rs-date">Date</label>
              <input id="rs-date" type="date" class="input" min="${h(today())}" value="${h(draft.date)}">
            </div>
          </div>
          <fieldset class="field" aria-describedby="rs-err">
            <legend class="field-label">Available times</legend>
            ${slots.length ? `<div class="slot-grid">${slots.map((t) => `
              <input class="choice-input" type="radio" name="rs-time" id="rs-t-${t.replace(':', '')}" value="${t}" ${draft.time === t ? 'checked' : ''}>
              <label class="slot tnum" for="rs-t-${t.replace(':', '')}">${h(T.fmtTime(t))}</label>`).join('')}</div>`
              : `<div class="callout callout--warn">${icon('calendar')}<p>No free times on this date.${next ? ` Next opening: <button type="button" class="btn btn--link" data-jump="${next.date}">${h(T.fmtDate(next.date))}, ${h(T.fmtTime(next.time))}</button>` : ''}</p></div>`}
            <p class="field-error" id="rs-err" ${draft.error ? '' : 'hidden'}>${icon('alert')}${h(draft.error)}</p>
          </fieldset>
          <p class="hint">${icon('message')}A reschedule notice is added to the demo reminder queue (not sent).</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn--ghost" data-close>Cancel</button>
            <button type="submit" class="btn btn--primary">Save new time</button>
          </div>
        </form>`;
      if (focusId && $(`#${focusId}`, d)) $(`#${focusId}`, d).focus();
    }

    d.addEventListener('change', (e) => {
      if (e.target.id === 'rs-doc') { draft.doctorId = e.target.value; draft.error = ''; draw('rs-doc'); }
      if (e.target.id === 'rs-date' && e.target.value) { draft.date = e.target.value; draft.error = ''; draw('rs-date'); }
      if (e.target.name === 'rs-time') { draft.time = e.target.value; draft.error = ''; $('#rs-err', d).hidden = true; }
    });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) CF.ui.closeDialog(d);
      const j = e.target.closest('[data-jump]');
      if (j) { draft.date = j.dataset.jump; draw('rs-date'); }
    });
    d.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!draft.time) { draft.error = 'Choose a new time.'; draw(); const f = $('.slot-grid .choice-input', d); if (f) f.focus(); return; }
      ui.flashId = a.id;
      const res = CF.store.reschedule(a.id, { doctorId: draft.doctorId, date: draft.date, time: draft.time });
      if (!res.ok) { draft.error = 'That time was just taken. Please choose another.'; state = CF.store.load(); draw(); return; }
      CF.ui.closeDialog(d);
      CF.ui.toast(`Moved to ${T.fmtDate(draft.date)}, ${T.fmtTime(draft.time)}`);
    });
    draw();
  }

  async function handleAction(action, id) {
    const a = state.appointments.find((x) => x.id === id);
    if (action === 'details') return detailsDialog(id);
    if (!a) return;
    ui.flashId = id;
    if (action === 'confirm') {
      CF.store.setStatus(id, 'confirmed');
      CF.ui.toast(`Confirmed ${a.patientName} · ${T.fmtTime(a.time)}`);
    } else if (action === 'complete') {
      CF.store.setStatus(id, 'completed');
      CF.ui.toast(`${a.patientName} marked completed`);
    } else if (action === 'cancel') {
      const ok = await CF.ui.confirmDialog({
        title: `Cancel ${a.patientName}’s appointment?`,
        message: `${T.fmtDateLong(a.date)} at ${T.fmtTime(a.time)}. The time becomes available to other patients and a cancellation notice is added to the demo queue.`,
        confirmLabel: 'Cancel appointment', cancelLabel: 'Keep appointment', danger: true
      });
      if (!ok) { ui.flashId = null; return; }
      ui.flashId = id;
      CF.store.setStatus(id, 'cancelled');
      CF.ui.toast('Appointment cancelled');
    } else if (action === 'reschedule') {
      rescheduleDialog(id);
    } else if (action === 'dismiss') {
      CF.store.dismissRequest(id);
      CF.ui.toast('Request dismissed — booking unchanged');
    }
  }

  /* =============== Events =============== */

  function bind() {
    $('#tabs').addEventListener('click', (e) => {
      const t = e.target.closest('[role="tab"]');
      if (t) setTab(t.id.replace('tab-', ''));
    });
    $('#tabs').addEventListener('keydown', (e) => {
      const i = TABS.findIndex((t) => t.id === ui.tab);
      const dir = CF.config.DIR === 'rtl' ? -1 : 1;
      let n = null;
      if (e.key === 'ArrowRight') n = (i + dir + TABS.length) % TABS.length;
      if (e.key === 'ArrowLeft') n = (i - dir + TABS.length) % TABS.length;
      if (e.key === 'Home') n = 0;
      if (e.key === 'End') n = TABS.length - 1;
      if (n !== null) { e.preventDefault(); setTab(TABS[n].id, true); }
    });

    $('#staff-meta').addEventListener('click', (e) => {
      if (e.target.closest('[data-action="goto-settings"]')) setTab('settings');
    });

    const appts = $('#panel-appointments');
    appts.addEventListener('input', (e) => {
      if (e.target.name === 'q') {
        ui.filters.q = e.target.value;
        renderAppointments();
        const q = $('#flt-q');
        q.focus();
        q.setSelectionRange(q.value.length, q.value.length);
      }
    });
    appts.addEventListener('change', (e) => {
      const n = e.target.name;
      if (['date', 'doctorId', 'status'].includes(n)) {
        ui.filters[n] = e.target.value;
        renderAppointments();
        const el = $(`[name="${n}"]`, appts);
        if (el) el.focus();
      }
    });
    appts.addEventListener('submit', (e) => e.preventDefault());

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.closest('dialog')) return;
      const action = btn.dataset.action;
      if (action === 'stat') {
        ui.filters.status = ui.filters.status === btn.dataset.status ? '' : btn.dataset.status;
        if (btn.dataset.status === 'booked' || btn.dataset.status === 'action') ui.filters.date = '';
        renderAppointments();
        $(`[data-status="${btn.dataset.status}"]`).focus();
      } else if (action === 'clear-filters') {
        ui.filters = { date: '', doctorId: '', status: '', q: '' };
        renderAppointments();
        $('#flt-q').focus();
      } else if (['details', 'confirm', 'complete', 'cancel', 'reschedule', 'dismiss'].includes(action)) {
        handleAction(action, btn.dataset.id);
      } else if (action === 'board-prev' || action === 'board-next') {
        ui.boardDate = T.addDays(ui.boardDate || today(), action === 'board-prev' ? -1 : 1);
        renderBoard();
        const again = $(`[data-action="${action}"]`);
        if (again) again.focus();
      } else if (action === 'board-today') {
        ui.boardDate = today();
        renderBoard();
        $('#board-date').focus();
      } else if (action === 'clear-reminders') {
        CF.ui.confirmDialog({
          title: 'Clear the demo outbox?', message: 'This only empties the demo list. No messages were ever sent.',
          confirmLabel: 'Clear queue', cancelLabel: 'Keep', danger: true
        }).then((ok) => { if (ok) { CF.store.clearReminders(); CF.ui.toast('Demo queue cleared'); } });
      } else if (action === 'svc-add') {
        ui.serviceDraft.push({ id: `s-${Date.now().toString(36)}`, name: '', duration: 20, description: '', active: true });
        ui.settingsDirty = true;
        renderSettings();
        $(`#svc-name-${ui.serviceDraft.length - 1}`).focus();
      } else if (action === 'svc-remove') {
        ui.serviceDraft.splice(Number(btn.dataset.index), 1);
        ui.serviceErrors = {};
        ui.settingsDirty = true;
        renderSettings();
      } else if (action === 'doc-add') {
        const id = `d-${Date.now().toString(36)}`;
        const blank = { id, name: '', specialty: '', initials: '+', tone: 1, serviceIds: [], active: true, availability: {} };
        for (let i = 0; i < 7; i++) blank.availability[i] = null;
        state.doctors.push(blank); // local only until saved
        ui.openDoctor = id;
        ui.settingsDirty = true;
        renderSettings();
        $(`#dn-${id}`).focus();
      }
    });

    $('#panel-board').addEventListener('change', (e) => {
      if (e.target.id === 'board-date' && e.target.value) { ui.boardDate = e.target.value; renderBoard(); $('#board-date').focus(); }
    });

    const settings = $('#panel-settings');
    settings.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'mode') {
        CF.store.updateSettings({ autoConfirm: t.value === 'auto' });
        CF.ui.toast(t.value === 'auto' ? 'New bookings will be confirmed automatically' : 'New bookings will wait for staff approval');
        return;
      }
      if (t.id === 'tz') {
        CF.store.updateSettings({ timezone: t.value });
        CF.ui.toast(`Clinic timezone set to ${t.value}`);
        return;
      }
      const row = t.closest('.svc-row');
      if (row) {
        const s = ui.serviceDraft[Number(row.dataset.index)];
        const f = t.dataset.field;
        if (f === 'active') { s.active = t.checked; row.classList.toggle('is-inactive', !t.checked); }
        if (f === 'duration') s.duration = Number(t.value);
        ui.settingsDirty = true;
        return;
      }
      const form = t.closest('.doc-form');
      if (form) {
        ui.settingsDirty = true;
        const m = /^on-(\d)$/.exec(t.name);
        if (m) {
          $(`[name="start-${m[1]}"]`, form).disabled = !t.checked;
          $(`[name="end-${m[1]}"]`, form).disabled = !t.checked;
        }
      }
    });
    settings.addEventListener('input', (e) => {
      const row = e.target.closest('.svc-row');
      if (row && e.target.dataset.field) {
        ui.serviceDraft[Number(row.dataset.index)][e.target.dataset.field] = e.target.value;
        ui.settingsDirty = true;
      }
      if (e.target.closest('.doc-form')) ui.settingsDirty = true;
    });
    settings.addEventListener('toggle', (e) => {
      if (e.target.matches('details.doc-editor') && e.target.open) ui.openDoctor = e.target.dataset.doctor;
    }, true);
    settings.addEventListener('submit', (e) => {
      e.preventDefault();
      if (e.target.id === 'svc-form') saveServicesForm();
      if (e.target.classList.contains('doc-form')) saveDoctorForm(e.target);
    });
  }

  /* =============== Boot =============== */

  function renderAll(force) {
    const pendingDoctors = ui.settingsDirty ? state && state.doctors.filter((d) => !d.name) : null;
    state = CF.store.load();
    renderHead();
    renderTabs();
    if (ui.tab === 'appointments') renderAppointments();
    if (ui.tab === 'board') renderBoard();
    if (ui.tab === 'reminders') renderReminders();
    if (ui.tab === 'settings') {
      if (force || !ui.settingsDirty) {
        ui.serviceDraft = null;
        ui.settingsDirty = false;
        renderSettings();
      } else if (pendingDoctors) {
        // keep unsaved new doctors visible while the user edits
        pendingDoctors.forEach((d) => { if (!state.doctors.find((x) => x.id === d.id)) state.doctors.push(d); });
      }
    }
    afterRender();
  }

  // Entrance stagger + count-up when a section first appears; highlight the row that just changed
  function afterRender() {
    const panel = $(`#panel-${ui.tab}`);
    if (ui.entering) {
      ui.entering = false;
      panel.classList.add('is-entering');
      $$('.stat-value', panel).forEach((el) => CF.motion.countUp(el));
      clearTimeout(afterRender.timer);
      afterRender.timer = setTimeout(() => panel.classList.remove('is-entering'), 900);
    }
    if (ui.flashId) {
      $$(`.appt[data-id="${ui.flashId}"]`, panel).forEach(CF.motion.flash);
      ui.flashId = null;
    }
  }

  function boot() {
    CF.applyI18n();
    const fromHash = location.hash.replace('#', '');
    if (TABS.find((t) => t.id === fromHash)) ui.tab = fromHash;
    state = CF.store.load();
    bind();
    CF.ui.bindDemoReset();
    renderAll(true);
    CF.store.subscribe(() => renderAll(false));
    setInterval(() => { state = CF.store.load(); renderHead(); if (ui.tab === 'board') renderBoard(); }, 60000);
    CF.ui.storageWarning();
  }

  boot();
})();
