/* Shared UI helpers for the patient page and the staff dashboard. */
(function () {
  const T = CF.time;

  function h(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  // Small inline icon set (stroke icons, 24px grid)
  const PATHS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    alert: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 10v4M12 18h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    sunset: '<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    tooth: '<path d="M7 3c-2 0-4 2-4 5 0 4 2 5 2.5 9 .3 2.5 1 4 2 4 1.5 0 1.5-5 4.5-5s3 5 4.5 5c1 0 1.7-1.5 2-4 .5-4 2.5-5 2.5-9 0-3-2-5-4-5-2 0-3 1-5 1S9 3 7 3z"/>',
    stethoscope: '<path d="M5 3v6a5 5 0 0 0 10 0V3"/><path d="M10 14v2a5 5 0 0 0 10 0v-3"/><circle cx="20" cy="11" r="2"/>',
    child: '<circle cx="12" cy="6" r="3"/><path d="M12 9v6M8 12h8M9 21l3-6 3 6"/>',
    syringe: '<path d="m18 2 4 4M17 7l3-3M19 9 8 20H4v-4L15 5zM14 4l6 6M10 8l2 2M7 11l2 2"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7z"/>',
    plugOff: '<path d="M2 2l20 20M9 2v4M15 2v4M6 8h9M18 8v3a6 6 0 0 1-1.2 3.6M14.6 17.4A6 6 0 0 1 6 11V8M12 17v5"/>'
  };

  function icon(name, cls) {
    return `<svg class="icon ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || ''}</svg>`;
  }

  const SERVICE_ICON = { 's-gp': 'stethoscope', 's-follow': 'repeat', 's-child': 'child', 's-vacc': 'syringe', 's-dental': 'tooth' };
  const serviceIcon = (id) => icon(SERVICE_ICON[id] || 'stethoscope');

  function statusBadge(status) {
    return `<span class="badge badge--${h(status)}"><span class="badge-dot" aria-hidden="true"></span>${h(CF.t(`status.${status}`))}</span>`;
  }

  function requestBadge(req) {
    if (!req) return '';
    return `<span class="badge badge--request">${icon(req.type === 'cancel' ? 'x' : 'repeat')}${h(CF.t(`request.${req.type}`))}</span>`;
  }

  function avatar(doctor, size) {
    return `<span class="avatar avatar--t${doctor.tone || 1} ${size ? `avatar--${size}` : ''}" aria-hidden="true">${h(doctor.initials || doctor.name.replace('Dr. ', '').split(' ').map((w) => w[0]).join('').slice(0, 2))}</span>`;
  }

  function maskPhone(phone) {
    const d = String(phone);
    return d.length > 4 ? `${d.slice(0, 4)} ••• ${d.slice(-3)}` : d;
  }

  function relativeDay(date, today) {
    if (date === today) return CF.t('common.today');
    if (date === T.addDays(today, 1)) return CF.t('common.tomorrow');
    return T.fmtDate(date);
  }

  /* ---------- Toasts ---------- */
  function toast(message, type) {
    let region = $('#toasts');
    if (!region) {
      region = document.createElement('div');
      region.id = 'toasts';
      region.className = 'toasts';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    const el = document.createElement('div');
    el.className = `toast toast--${type || 'success'}`;
    el.innerHTML = `${icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check')}<span>${h(message)}</span>`;
    region.appendChild(el);
    setTimeout(() => { el.classList.add('is-leaving'); }, 3600);
    setTimeout(() => { el.remove(); }, 3800);
  }

  /* ---------- Dialogs (native <dialog>: focus trap + Esc built in) ---------- */
  function closeDialog(d) {
    const opener = d._opener;
    if (d.open) d.close();
    d.remove();
    if (opener && opener.isConnected) opener.focus();
  }

  function openDialog(html, labelId, cls) {
    const d = document.createElement('dialog');
    d.className = `dialog ${cls || ''}`;
    d.setAttribute('aria-labelledby', labelId);
    d.innerHTML = html;
    d._opener = document.activeElement;
    document.body.appendChild(d);
    d.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(d); });
    d.addEventListener('click', (e) => { if (e.target === d) closeDialog(d); });
    d.showModal();
    return d;
  }

  function confirmDialog(opts) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'dialog dialog--sm';
      d.setAttribute('aria-labelledby', 'cd-title');
      d.innerHTML = `
        <form method="dialog" class="dialog-body">
          <h2 id="cd-title" class="dialog-title">${h(opts.title)}</h2>
          <p class="muted">${h(opts.message)}</p>
          <div class="dialog-actions">
            <button value="cancel" class="btn btn--ghost">${h(opts.cancelLabel || 'Keep it')}</button>
            <button value="ok" class="btn ${opts.danger ? 'btn--danger' : 'btn--primary'}">${h(opts.confirmLabel || 'Confirm')}</button>
          </div>
        </form>`;
      document.body.appendChild(d);
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        closeDialog(d);
        resolve(ok);
      };
      // Resolve from the click itself rather than relying on the 'close' event timing
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button[value]');
        if (b) { e.preventDefault(); finish(b.value === 'ok'); }
        else if (e.target === d) finish(false);
      });
      d.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
      d.addEventListener('close', () => finish(false));
      d.showModal();
      $('button[value="cancel"]', d).focus();
    });
  }

  /* ---------- Clinic open/closed indicator ---------- */
  function openStatus(state) {
    const now = CF.store.now(state);
    const dow = T.weekday(now.date);
    const today = state.clinic.hours[dow];
    if (today && now.minutes >= T.toMin(today.open) && now.minutes < T.toMin(today.close)) {
      return { open: true, text: CF.t('clinic.openNow', { time: T.fmtTime(today.close) }) };
    }
    for (let i = 0; i < 8; i++) {
      const date = T.addDays(now.date, i);
      const hrs = state.clinic.hours[T.weekday(date)];
      if (!hrs) continue;
      if (i === 0 && now.minutes >= T.toMin(hrs.open)) continue;
      const dayLabel = i === 0 ? 'today' : i === 1 ? 'tomorrow' : T.fmtWeekdayName(T.weekday(date), 'short');
      return { open: false, text: CF.t('clinic.closedOpensAt', { day: dayLabel, time: T.fmtTime(hrs.open) }) };
    }
    return { open: false, text: CF.t('clinic.closed') };
  }

  function hoursRows(state, highlightDow) {
    // Week starts Saturday in Egypt; keep the order configurable later
    const order = [6, 0, 1, 2, 3, 4, 5];
    return order.map((dow) => {
      const hrs = state.clinic.hours[dow];
      return `<div class="hours-row ${dow === highlightDow ? 'is-today' : ''}">
        <dt>${h(T.fmtWeekdayName(dow))}${dow === highlightDow ? ' <span class="sr-only">(today)</span>' : ''}</dt>
        <dd class="tnum">${hrs ? `${h(T.fmtTime(hrs.open))} – ${h(T.fmtTime(hrs.close))}` : '<span class="muted">Closed</span>'}</dd>
      </div>`;
    }).join('');
  }

  // Delegated once, so buttons rendered later also work
  let resetBound = false;
  /* ---------- Countdown to an appointment (clinic time) ---------- */
  function minutesUntil(state, appt) {
    const now = CF.store.now(state);
    const days = Math.round((Date.parse(`${appt.date}T00:00:00Z`) - Date.parse(`${now.date}T00:00:00Z`)) / 86400000);
    return days * 1440 + T.toMin(appt.time) - now.minutes;
  }

  function countdown(state, appt) {
    const m = minutesUntil(state, appt);
    if (m < -appt.duration) return null;
    if (m <= 0) return { text: 'Happening now', soon: true };
    if (m < 60) return { text: `Starts in ${m} min`, soon: true };
    const days = Math.floor(m / 1440);
    const hours = Math.floor((m % 1440) / 60);
    if (days === 0) return { text: `In ${hours} h ${m % 60} min`, soon: true };
    const dayWord = `${days} day${days > 1 ? 's' : ''}`;
    if (days < 3 && hours) return { text: `In ${dayWord}, ${hours} h`, soon: false };
    return { text: `In ${dayWord}`, soon: false };
  }

  /* ---------- "Add to calendar" (.ics generated locally, nothing uploaded) ---------- */
  function icsEscape(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  }

  function buildIcs(state, appt) {
    const doctor = CF.store.lookup(state).doctor(appt.doctorId);
    const stamp = (date, min) => `${date.replace(/-/g, '')}T${T.toHHMM(min).replace(':', '')}00`;
    const start = T.toMin(appt.time);
    const utcNow = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ClinicFlow demo//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${appt.ref}@clinicflow.demo`,
      `DTSTAMP:${utcNow}`,
      `DTSTART;TZID=${state.settings.timezone}:${stamp(appt.date, start)}`,
      `DTEND;TZID=${state.settings.timezone}:${stamp(appt.date, start + appt.duration)}`,
      `SUMMARY:${icsEscape(`Appointment at ${state.clinic.name}`)}`,
      `LOCATION:${icsEscape(state.clinic.address)}`,
      `DESCRIPTION:${icsEscape(`With ${doctor ? doctor.name : 'the clinic'}. Reference ${appt.ref}. ClinicFlow demo booking — not a real appointment.`)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Appointment reminder', 'TRIGGER:-PT2H', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', ''
    ].join('\r\n');
  }

  function downloadIcs(state, appt) {
    const blob = new Blob([buildIcs(state, appt)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clinic-appointment-${appt.ref}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function bindDemoReset() {
    if (resetBound) return;
    resetBound = true;
    document.addEventListener('click', async (e) => {
      if (!e.target.closest('[data-action="reset-demo"]')) return;
      const ok = await confirmDialog({
        title: 'Reset demo data?',
        message: 'This removes every booking, setting and reminder you created in this browser and restores the sample clinic.',
        confirmLabel: 'Reset demo', danger: true, cancelLabel: 'Cancel'
      });
      if (ok) { CF.store.reset(); toast(CF.t('ok.reset')); }
    });
  }

  function storageWarning() {
    if (!CF.store.storageAvailable()) toast(CF.t('err.storage'), 'error');
  }

  CF.ui = { h, $, $$, icon, openDialog, closeDialog, countdown, minutesUntil, buildIcs, downloadIcs, serviceIcon, statusBadge, requestBadge, avatar, maskPhone, relativeDay, toast, confirmDialog, openStatus, hoursRows, bindDemoReset, storageWarning };
})();
