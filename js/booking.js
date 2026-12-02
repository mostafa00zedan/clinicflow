/* Patient booking page: clinic profile, booking wizard, confirmation, manage-booking. */
(function () {
  const { h, $, $$, icon } = CF.ui;
  const T = CF.time;
  const S = CF.slots;

  const STEPS = [
    { key: 'service', label: 'Service', title: 'What do you need?' },
    { key: 'doctor', label: 'Doctor', title: 'Choose your doctor' },
    { key: 'time', label: 'Date & time', title: 'Pick a date and time' },
    { key: 'details', label: 'Details', title: 'Who is the appointment for?' },
    { key: 'review', label: 'Review', title: 'Check and confirm' }
  ];
  const REASONS = ['Schedule conflict', 'Travel', 'Feeling better', 'Booked by mistake', 'Other reason'];

  const wiz = {
    step: 0, serviceId: null, doctorId: null, date: null, time: null,
    patientName: '', phone: '', consent: false, errors: {}, notice: null, done: null
  };
  const mg = { ref: '', error: '', apptId: null, panel: null, date: null, time: null, reason: '', errors: {}, sent: null };
  let state;
  let route = 'book';

  const lk = () => CF.store.lookup(state);
  const today = () => CF.store.now(state).date;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* =============== Clinic profile =============== */

  function renderHero() {
    const c = state.clinic;
    // Accent the last word of the clinic name with the brand gradient
    const words = c.name.split(' ');
    const last = words.pop();
    $('#clinic-name').innerHTML = `${h(words.join(' '))} <span class="grad-text">${h(last)}</span>`;
    $('#clinic-tagline').textContent = c.tagline;
    const open = CF.ui.openStatus(state);
    $('#clinic-meta').innerHTML = `
      <li class="status-pill ${open.open ? 'is-open' : 'is-closed'}"><span class="pulse" aria-hidden="true"></span>${h(open.text)}</li>
      <li>${icon('pin')}<span>${h(c.address)}</span></li>
      <li>${icon('phone')}<span class="tnum" dir="ltr">${h(c.phone)}</span></li>`;
    renderHeroCard();
  }

  // Floating "next available" card: the soonest opening across all doctors
  function nextAvailable() {
    let best = null;
    state.doctors.filter((d) => d.active).forEach((d) => {
      d.serviceIds.forEach((serviceId) => {
        const s = lk().service(serviceId);
        if (!s || !s.active) return;
        const e = S.earliest(state, { doctorId: d.id, serviceId, days: 7 });
        if (e && (!best || T.key(e.date, e.time) < T.key(best.date, best.time))) best = Object.assign({ doctor: d, service: s }, e);
      });
    });
    return best;
  }

  function renderHeroCard() {
    const n = nextAvailable();
    $('#hero-card').innerHTML = n ? `
      <p class="hero-card-label"><span class="live-dot" aria-hidden="true"></span>Next available</p>
      <div class="hero-card-doc">${CF.ui.avatar(n.doctor, 'lg')}<div><strong>${h(n.doctor.name)}</strong><span>${h(n.doctor.specialty)}</span></div></div>
      <p class="hero-card-time tnum">${h(whenLabel(n.date, n.time))}</p>
      <p class="hero-card-svc">${CF.ui.serviceIcon(n.service.id)}${h(n.service.name)} · ${h(CF.t('common.min', { n: n.service.duration }))}</p>
      <svg class="hero-pulse" viewBox="0 0 420 80" aria-hidden="true">
        <path class="hero-pulse-base" d="M0 46 H150 l12 -20 l14 44 l14 -60 l14 48 l10 -12 H420"/>
        <path class="hero-pulse-trace" pathLength="1" d="M0 46 H150 l12 -20 l14 44 l14 -60 l14 48 l10 -12 H420"/>
      </svg>
      <button type="button" class="btn btn--primary btn--sm hero-card-btn" data-action="hero-book" data-doctor="${h(n.doctor.id)}" data-service="${h(n.service.id)}">Book this time<span class="sr-only">: ${h(n.doctor.name)}, ${h(whenLabel(n.date, n.time))}</span></button>`
      : `<p class="hero-card-label">Next available</p><p class="muted">No openings this week. Choose a date further ahead below.</p>`;
  }

  function scrollToBooking() {
    $('#booking').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function helpDialog() {
    const c = state.clinic;
    const open = CF.ui.openStatus(state);
    const d = CF.ui.openDialog(`
      <div class="dialog-body">
        <div class="dialog-head">
          <div><p class="eyebrow">We’re here to help</p><h2 class="dialog-title" id="help-title">${h(c.name)}</h2></div>
          <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
        </div>
        <p class="status-pill ${open.open ? 'is-open' : 'is-closed'}"><span class="pulse" aria-hidden="true"></span>${h(open.text)}</p>
        <ul class="help-list">
          <li><a href="tel:${h(c.phone.replace(/\s/g, ''))}">${icon('phone')}<span><strong>Call reception</strong><span class="tnum" dir="ltr">${h(c.phone)}</span></span></a></li>
          <li><a href="#manage" data-close>${icon('search')}<span><strong>Find my booking</strong><span>Check status or ask for a change</span></span></a></li>
          <li><button type="button" data-help="book">${icon('calendar')}<span><strong>Book an appointment</strong><span>Takes under a minute</span></span></button></li>
        </ul>
        <p class="callout callout--demo small">${icon('plugOff')}<span>Live chat and WhatsApp aren’t connected in this demo, and the phone number is a sample.</span></p>
      </div>`, 'help-title');
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) CF.ui.closeDialog(d);
      if (e.target.closest('[data-help="book"]')) {
        CF.ui.closeDialog(d);
        if (route !== 'book') location.hash = '#book';
        setTimeout(scrollToBooking, 50);
      }
    });
  }

  function renderInfo() {
    const c = state.clinic;
    const nowDow = T.weekday(today());
    const doctors = state.doctors.filter((d) => d.active);
    const services = state.services.filter((s) => s.active);
    $('#clinic-info').innerHTML = `
      <section class="card info-card" aria-labelledby="hours-title">
        <h2 id="hours-title" class="card-title">${icon('clock')}Opening hours</h2>
        <dl class="hours">${CF.ui.hoursRows(state, nowDow)}</dl>
        <p class="hint">Times shown in clinic time (${h(state.settings.timezone.replace('_', ' '))}).</p>
      </section>
      <section class="card info-card" aria-labelledby="loc-title">
        <h2 id="loc-title" class="card-title">${icon('pin')}Location</h2>
        <div class="map" role="img" aria-label="Illustrative map of the clinic location in Zamalek">
          <span class="map-river" aria-hidden="true"></span>
          <span class="map-road map-road--a" aria-hidden="true"></span>
          <span class="map-road map-road--b" aria-hidden="true"></span>
          <span class="map-pin" aria-hidden="true">${icon('pin')}</span>
          <span class="map-label" aria-hidden="true">Map preview</span>
        </div>
        <p class="info-strong">${h(c.address)}</p>
        <p class="muted small">${h(c.landmark)}</p>
      </section>
      <section class="card info-card" aria-labelledby="team-title">
        <h2 id="team-title" class="card-title">${icon('user')}Our doctors</h2>
        <ul class="team-list">${doctors.map((d) => `
          <li>${CF.ui.avatar(d)}<span><span class="info-strong">${h(d.name)}</span><span class="muted small d-block">${h(d.specialty)}</span></span></li>`).join('')}
        </ul>
      </section>
      <section class="card info-card" aria-labelledby="svc-title">
        <h2 id="svc-title" class="card-title">${icon('stethoscope')}Services</h2>
        <ul class="svc-list">${services.map((s) => `
          <li><span>${h(s.name)}</span><span class="muted small tnum">${h(CF.t('common.min', { n: s.duration }))}</span></li>`).join('')}
        </ul>
      </section>`;
  }

  /* =============== Booking wizard =============== */

  function stepper() {
    return `<ol class="stepper" aria-label="Booking progress">${STEPS.map((s, i) => {
      const cls = i < wiz.step ? 'is-done' : i === wiz.step ? 'is-current' : '';
      const inner = `<span class="stepper-label">${h(s.label)}</span>`;
      return `<li class="${cls}" ${i === wiz.step ? 'aria-current="step"' : ''}>${i < wiz.step
        ? `<button type="button" class="stepper-btn" data-action="goto" data-step="${i}" aria-label="Step ${i + 1}: ${h(s.label)}, completed. Edit">${inner}</button>`
        : `<span class="stepper-btn" aria-label="Step ${i + 1}: ${h(s.label)}">${inner}</span>`}</li>`;
    }).join('')}</ol>`;
  }

  function choiceInput(name, id, value, checked, disabled) {
    return `<input class="choice-input" type="radio" name="${name}" id="${id}" value="${h(value)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>`;
  }

  function panelService() {
    const services = state.services.filter((s) => s.active && state.doctors.some((d) => d.active && d.serviceIds.includes(s.id)));
    if (!services.length) return emptyState('No services are open for booking right now.', 'Please call the clinic to book.');
    return `<fieldset class="choice-grid">
      <legend class="sr-only">Service</legend>
      ${services.map((s, i) => `
        ${choiceInput('service', `svc-${s.id}`, s.id, wiz.serviceId === s.id)}
        <label for="svc-${s.id}" class="choice-card" style="--i:${i}">
          <span class="choice-icon">${CF.ui.serviceIcon(s.id)}</span>
          <span class="choice-body">
            <span class="choice-title">${h(s.name)}</span>
            <span class="choice-desc">${h(s.description)}</span>
          </span>
          <span class="choice-meta tnum">${icon('clock')}${h(CF.t('common.min', { n: s.duration }))}</span>
          <span class="choice-check" aria-hidden="true">${icon('check')}</span>
        </label>`).join('')}
    </fieldset>`;
  }

  function workingDays(doctor) {
    return [6, 0, 1, 2, 3, 4, 5].map((dow) => {
      const on = !!(doctor.availability[dow] && state.clinic.hours[dow]);
      return `<span class="day-dot ${on ? 'is-on' : ''}" title="${h(T.fmtWeekdayName(dow))}">${h(T.fmtWeekdayName(dow, 'narrow'))}</span>`;
    }).join('');
  }

  function whenLabel(date, time) {
    return `${CF.ui.relativeDay(date, today())}, ${T.fmtTime(time)}`;
  }

  function panelDoctor() {
    const doctors = state.doctors.filter((d) => d.active && d.serviceIds.includes(wiz.serviceId));
    if (!doctors.length) return emptyState('No doctor offers this service at the moment.', 'Choose a different service.', 'goto', 0);
    return `<fieldset class="choice-grid choice-grid--doctors">
      <legend class="sr-only">Doctor</legend>
      ${doctors.map((d, i) => {
        const first = S.earliest(state, { doctorId: d.id, serviceId: wiz.serviceId });
        const workingNames = [6, 0, 1, 2, 3, 4, 5].filter((dow) => d.availability[dow] && state.clinic.hours[dow]).map((dow) => T.fmtWeekdayName(dow)).join(', ');
        return `
        ${choiceInput('doctor', `doc-${d.id}`, d.id, wiz.doctorId === d.id, !first)}
        <label for="doc-${d.id}" class="choice-card choice-card--doctor" style="--i:${i}">
          ${CF.ui.avatar(d, 'lg')}
          <span class="choice-body">
            <span class="choice-title">${h(d.name)}</span>
            <span class="choice-desc">${h(d.specialty)}</span>
            <span class="day-dots" aria-label="Works ${h(workingNames)}">${workingDays(d)}</span>
          </span>
          <span class="choice-next ${first ? '' : 'is-none'}">
            ${first ? `<span class="small muted">Next available</span><span class="tnum">${h(whenLabel(first.date, first.time))}</span>`
              : '<span class="small">No openings in the next 3 weeks</span>'}
          </span>
          <span class="choice-check" aria-hidden="true">${icon('check')}</span>
        </label>
        ${first ? `<button type="button" class="quick-pick" data-action="earliest" data-doctor="${h(d.id)}">${icon('arrowRight')}Book ${h(whenLabel(first.date, first.time))}<span class="sr-only"> with ${h(d.name)}</span></button>` : ''}`;
      }).join('')}
    </fieldset>`;
  }

  function panelTime() {
    const days = S.dates(state, { doctorId: wiz.doctorId, serviceId: wiz.serviceId });
    const anyOpen = days.some((d) => d.count > 0);
    if (!anyOpen) {
      return emptyState('This doctor has no openings in the next 3 weeks.', 'Try another doctor for the same service.', 'goto', 1);
    }
    if (!wiz.date || !days.find((d) => d.date === wiz.date && d.count > 0)) {
      wiz.date = days.find((d) => d.count > 0).date;
    }
    const max = Math.max(...days.map((d) => d.count));
    const slots = S.forDay(state, { doctorId: wiz.doctorId, serviceId: wiz.serviceId, date: wiz.date });
    if (wiz.time && !slots.includes(wiz.time)) wiz.time = null;

    const groups = { morning: [], afternoon: [], evening: [] };
    slots.forEach((t) => groups[S.period(t)].push(t));
    const periodIcon = { morning: 'sunset', afternoon: 'sun', evening: 'moon' };
    let n = 0; // running index for the stagger animation

    return `
      ${wiz.notice ? `<div class="callout callout--${wiz.notice.type}" role="alert">${icon('alert')}<p>${h(wiz.notice.text)}</p></div>` : ''}
      <fieldset class="date-fieldset">
        <legend class="field-label">Date <span class="muted small">· next ${CF.config.BOOKING_WINDOW_DAYS} days</span></legend>
        <div class="date-strip" role="presentation">
          ${days.map((d, i) => {
            const level = d.count === 0 ? 0 : Math.max(1, Math.ceil((d.count / max) * 3));
            const dow = T.weekday(d.date);
            const off = d.count === 0;
            const label = `${T.fmtDateLong(d.date)}, ${off ? 'no times available' : `${d.count} times available`}`;
            return `
            ${choiceInput('date', `date-${d.date}`, d.date, wiz.date === d.date, off)}
            <label for="date-${d.date}" class="date-chip ${off ? 'is-off' : ''}" style="--i:${i}" aria-label="${h(label)}">
              <span class="date-dow">${h(d.date === today() ? CF.t('common.today') : T.fmtWeekdayName(dow, 'short'))}</span>
              <span class="date-day tnum">${h(T.fmtDate(d.date, { weekday: undefined, month: undefined, day: 'numeric' }))}</span>
              <span class="date-mon">${h(T.fmtDate(d.date, { weekday: undefined, day: undefined, month: 'short' }))}</span>
              <span class="meter meter--${level}" aria-hidden="true"><i></i><i></i><i></i></span>
            </label>`;
          }).join('')}
        </div>
      </fieldset>
      <fieldset class="slot-fieldset" aria-describedby="time-error">
        <legend class="field-label">Available times on ${h(T.fmtDateLong(wiz.date))}</legend>
        ${['morning', 'afternoon', 'evening'].filter((p) => groups[p].length).map((p) => `
          <div class="slot-group">
            <p class="slot-group-title">${icon(periodIcon[p])}${h(CF.t(`period.${p}`))}<span class="muted tnum">${groups[p].length}</span></p>
            <div class="slot-grid">${groups[p].map((t) => `
              ${choiceInput('time', `time-${t.replace(':', '')}`, t, wiz.time === t)}
              <label for="time-${t.replace(':', '')}" class="slot tnum" style="--i:${n++}">${h(T.fmtTime(t))}</label>`).join('')}
            </div>
          </div>`).join('')}
        <p class="hint">${icon('info')}Each ${h(lk().service(wiz.serviceId).name.toLowerCase())} takes ${h(CF.t('common.min', { n: lk().service(wiz.serviceId).duration }))}. Times are in clinic time.</p>
        <p id="time-error" class="field-error" ${wiz.errors.time ? '' : 'hidden'}>${icon('alert')}${h(wiz.errors.time || '')}</p>
      </fieldset>`;
  }

  function field(o) {
    const err = wiz.errors[o.name];
    return `<div class="field ${err ? 'has-error' : ''}">
      <label for="f-${o.name}" class="field-label">${h(o.label)}</label>
      ${o.hint ? `<p id="f-${o.name}-hint" class="hint">${h(o.hint)}</p>` : ''}
      <input id="f-${o.name}" name="${o.name}" class="input" type="${o.type}" value="${h(wiz[o.name])}"
        autocomplete="${o.autocomplete}" ${o.inputmode ? `inputmode="${o.inputmode}"` : ''} ${o.dir ? `dir="${o.dir}"` : ''}
        maxlength="${o.max}" required aria-required="true" aria-invalid="${err ? 'true' : 'false'}"
        aria-describedby="${o.hint ? `f-${o.name}-hint ` : ''}f-${o.name}-error">
      <p id="f-${o.name}-error" class="field-error" ${err ? '' : 'hidden'}>${icon('alert')}${h(err || '')}</p>
    </div>`;
  }

  function panelDetails() {
    const consentErr = wiz.errors.consent;
    return `
      <div class="callout callout--info">${icon('shield')}<p>We only ask for a name and phone number. <strong>Please don’t share symptoms or medical details</strong> — you can discuss those with your doctor at the visit.</p></div>
      <div class="field-row">
        ${field({ name: 'patientName', label: 'Patient’s full name', type: 'text', autocomplete: 'name', max: 80 })}
        ${field({ name: 'phone', label: 'Mobile number', type: 'tel', autocomplete: 'tel', inputmode: 'tel', dir: 'ltr', max: 20, hint: 'The clinic uses this to confirm or change your appointment.' })}
      </div>
      <div class="consent ${consentErr ? 'has-error' : ''}">
        <input type="checkbox" id="f-consent" name="consent" ${wiz.consent ? 'checked' : ''} aria-describedby="f-consent-desc f-consent-error" aria-invalid="${consentErr ? 'true' : 'false'}">
        <label for="f-consent">
          <span class="consent-title">I agree to how my booking details are handled</span>
          <span id="f-consent-desc" class="consent-desc">My name and phone number will be used only to manage this appointment and send appointment reminders. In this demo they are saved in this browser only and never sent anywhere.</span>
        </label>
      </div>
      <p id="f-consent-error" class="field-error" ${consentErr ? '' : 'hidden'}>${icon('alert')}${h(consentErr || '')}</p>`;
  }

  function summaryRows(appt, withEdit) {
    const s = lk().service(appt.serviceId);
    const d = lk().doctor(appt.doctorId);
    const rows = [
      ['Service', `${h(s ? s.name : '—')} <span class="muted">· ${h(CF.t('common.min', { n: appt.duration || (s && s.duration) }))}</span>`, 0],
      ['Doctor', h(d ? d.name : '—'), 1],
      ['Date', h(T.fmtDateLong(appt.date)), 2],
      ['Time', `<span class="tnum">${h(T.fmtTime(appt.time))}</span>`, 2]
    ];
    if (appt.patientName) rows.push(['Patient', h(appt.patientName), 3]);
    if (appt.phone) rows.push(['Mobile', `<span class="tnum" dir="ltr">${h(withEdit ? appt.phone : CF.ui.maskPhone(appt.phone))}</span>`, 3]);
    return `<dl class="summary">${rows.map(([k, v, step]) => `
      <div class="summary-row"><dt>${k}</dt><dd>${v}</dd>${withEdit ? `<dd class="summary-edit"><button type="button" class="btn btn--link" data-action="goto" data-step="${step}">Change<span class="sr-only"> ${k.toLowerCase()}</span></button></dd>` : ''}</div>`).join('')}
    </dl>`;
  }

  function panelReview() {
    const auto = state.settings.autoConfirm;
    return `
      <div class="review">${summaryRows({ serviceId: wiz.serviceId, doctorId: wiz.doctorId, date: wiz.date, time: wiz.time, patientName: wiz.patientName, phone: wiz.phone }, true)}</div>
      <div class="callout ${auto ? 'callout--success' : 'callout--warn'}">
        ${icon(auto ? 'check' : 'clock')}
        <p>${auto
          ? '<strong>Instant confirmation.</strong> Your appointment is confirmed as soon as you book.'
          : '<strong>The clinic reviews new bookings.</strong> Your request will show as “Pending approval” until staff confirm it.'}</p>
      </div>`;
  }

  function emptyState(title, text, action, step) {
    return `<div class="empty">
      <span class="empty-icon">${icon('calendar')}</span>
      <p class="empty-title">${h(title)}</p>
      <p class="muted">${h(text)}</p>
      ${action ? `<button type="button" class="btn btn--secondary" data-action="${action}" data-step="${step}">${icon('arrowLeft')}${step === 0 ? 'Choose another service' : 'Choose another doctor'}</button>` : ''}
    </div>`;
  }

  function selectionLine() {
    const parts = [];
    const s = wiz.serviceId && lk().service(wiz.serviceId);
    const d = wiz.doctorId && lk().doctor(wiz.doctorId);
    if (s) parts.push(s.name);
    if (d && wiz.step >= 1) parts.push(d.name);
    if (wiz.time && wiz.step >= 2) parts.push(`${T.fmtDate(wiz.date)}, ${T.fmtTime(wiz.time)}`);
    return parts.length ? parts.map(h).join(' <span aria-hidden="true">·</span> ') : 'Nothing selected yet';
  }

  function renderBooking() {
    const root = $('#booking');
    const activeId = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
    const anim = wiz.anim;
    wiz.anim = null;
    root.classList.remove('anim-fwd', 'anim-back', 'anim-slots');
    if (anim) root.classList.add(`anim-${anim}`);
    if (wiz.done) { root.innerHTML = confirmation(); return; }

    const step = STEPS[wiz.step];
    const panels = [panelService, panelDoctor, panelTime, panelDetails, panelReview];
    const last = wiz.step === STEPS.length - 1;
    root.innerHTML = `
      <header class="booking-head">
        <div>
          <h2 id="booking-title" class="card-title card-title--lg">Book an appointment</h2>
          <p class="muted small">Step ${wiz.step + 1} of ${STEPS.length}<span class="step-name-inline" aria-hidden="true"> · ${h(step.label)}</span></p>
        </div>
        ${stepper()}
      </header>
      <form class="booking-body" id="booking-form" novalidate>
        <div class="step-stage">
          <h3 id="step-heading" class="step-heading" tabindex="-1">${h(step.title)}</h3>
          ${panels[wiz.step]()}
        </div>
        <div class="booking-foot">
          <p class="selection small" aria-live="polite"><span class="sr-only">Your selection: </span>${selectionLine()}</p>
          <div class="booking-actions">
            ${wiz.step > 0 ? `<button type="button" class="btn btn--ghost" data-action="back">${icon('arrowLeft')}Back</button>` : ''}
            <button type="submit" class="btn btn--primary btn--lg" ${canContinue() ? '' : 'aria-disabled="true"'}>
              ${last ? (state.settings.autoConfirm ? 'Confirm booking' : 'Send booking request') : 'Continue'}${last ? '' : icon('arrowRight')}
            </button>
          </div>
        </div>
      </form>`;
    if (activeId && document.getElementById(activeId)) document.getElementById(activeId).focus({ preventScroll: true });
    const sel = $('.date-chip input:checked, .choice-input[name="date"]:checked', root);
    if (sel) {
      const chip = sel.nextElementSibling;
      const strip = $('.date-strip', root);
      if (chip && strip) strip.scrollLeft = Math.max(0, chip.offsetLeft - strip.offsetLeft - 8);
    }
  }

  function canContinue() {
    if (wiz.step === 0) return !!wiz.serviceId;
    if (wiz.step === 1) return !!wiz.doctorId;
    return true;
  }

  function goStep(n) {
    wiz.anim = n >= wiz.step ? 'fwd' : 'back';
    wiz.step = n;
    wiz.errors = {};
    if (n !== 2) wiz.notice = null;
    renderBooking();
    focusHeading('#step-heading');
  }

  function focusHeading(sel) {
    const el = $(sel);
    if (!el) return;
    el.focus({ preventScroll: true });
    const card = $('#booking');
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function next() {
    if (wiz.step === 0 && !wiz.serviceId) return CF.ui.toast('Choose a service to continue.', 'info');
    if (wiz.step === 1 && !wiz.doctorId) return CF.ui.toast('Choose a doctor to continue.', 'info');
    if (wiz.step === 2 && !wiz.time) {
      wiz.errors = { time: CF.t('err.chooseTime') };
      renderBooking();
      const first = $('.slot-grid .choice-input');
      if (first) first.focus();
      return;
    }
    if (wiz.step === 3) {
      const v = CF.store.validatePatient(wiz);
      wiz.errors = v.errors;
      if (Object.keys(v.errors).length) {
        renderBooking();
        const firstErr = $('[aria-invalid="true"]');
        if (firstErr) firstErr.focus();
        return;
      }
    }
    if (wiz.step === 4) return submit();
    goStep(wiz.step + 1);
  }

  function submit() {
    const res = CF.store.createBooking({
      serviceId: wiz.serviceId, doctorId: wiz.doctorId, date: wiz.date, time: wiz.time,
      patientName: wiz.patientName, phone: wiz.phone, consent: wiz.consent
    });
    if (!res.ok && res.code === 'slot_taken') {
      wiz.time = null;
      wiz.step = 2;
      wiz.notice = { type: 'error', text: CF.t('err.slotTaken') };
      renderBooking();
      focusHeading('#step-heading');
      return;
    }
    if (!res.ok) {
      wiz.errors = res.errors || {};
      goStep(3);
      return;
    }
    wiz.done = res.appt;
    renderBooking();
    focusHeading('#done-heading');
    if (res.appt.status === 'confirmed') CF.motion.celebrate($('.done'));
  }

  function confirmation() {
    const a = wiz.done;
    const pending = a.status === 'pending';
    return `
      <div class="done">
        <div class="ticket">
          <div class="ticket-top ${pending ? 'is-pending' : ''}">
            <span class="ticket-seal" aria-hidden="true">${pending ? CF.motion.clockSvg() : CF.motion.checkSvg()}</span>
            <div>
              <h2 id="done-heading" class="ticket-title" tabindex="-1">${pending ? 'Request received' : 'You’re booked'}</h2>
              <p>${pending
                ? 'The clinic will review and confirm your appointment. Check its status any time with your reference.'
                : `We look forward to seeing ${h(a.patientName.split(' ')[0])} at ${h(state.clinic.name)}.`}</p>
            </div>
          </div>
          <div class="ticket-ref">
            <div>
              <span class="ticket-label">Booking reference</span>
              <span class="ref-code tnum" id="ref-code" aria-label="${h(a.ref.split('').join(' '))}">${CF.motion.flap(a.ref)}</span>
            </div>
            <button type="button" class="btn btn--secondary btn--sm" data-action="copy" data-ref="${h(a.ref)}">${icon('copy')}Copy</button>
          </div>
          <div class="ticket-perf" aria-hidden="true"></div>
          <div class="ticket-body">
            <div class="ticket-status">${CF.ui.statusBadge(a.status)}${countdownPill(a)}</div>
            ${summaryRows(a, false)}
            <p class="small muted">Please arrive 10 minutes early. ${h(state.clinic.address)}.</p>
          </div>
        </div>
        <div class="callout callout--demo">
          ${icon('plugOff')}
          <p><strong>Demo reminder queued, not sent.</strong> A live system would send a WhatsApp ${pending ? 'acknowledgement' : 'confirmation and a day-before reminder'}. Here they only appear in the staff view’s demo queue.</p>
        </div>
        <div class="done-actions">
          <a class="btn btn--primary" href="#manage/${h(a.ref)}">Manage this booking</a>
          <button type="button" class="btn btn--secondary" data-action="ics" data-ref="${h(a.ref)}">${icon('calendar')}Add to calendar</button>
          <button type="button" class="btn btn--ghost" data-action="restart">Book another appointment</button>
        </div>
      </div>`;
  }

  function bindBooking() {
    const root = $('#booking');

    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'service') {
        wiz.serviceId = t.value;
        const doc = wiz.doctorId && lk().doctor(wiz.doctorId);
        if (!doc || !doc.serviceIds.includes(wiz.serviceId)) wiz.doctorId = null;
        wiz.time = null;
      } else if (t.name === 'doctor') {
        wiz.doctorId = t.value;
        wiz.time = null;
      } else if (t.name === 'date') {
        wiz.anim = 'slots';
        wiz.date = t.value;
        wiz.time = null;
        wiz.notice = null;
      } else if (t.name === 'time') {
        wiz.time = t.value;
        wiz.errors = {};
        wiz.notice = null;
      } else if (t.name === 'consent') {
        wiz.consent = t.checked;
        if (t.checked) delete wiz.errors.consent;
      } else return;
      renderBooking();
    });

    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.name === 'patientName' || t.name === 'phone') {
        wiz[t.name] = t.value;
        if (wiz.errors[t.name]) {
          delete wiz.errors[t.name];
          t.setAttribute('aria-invalid', 'false');
          t.closest('.field').classList.remove('has-error');
          const err = $(`#f-${t.name}-error`);
          if (err) err.hidden = true;
        }
      }
    });

    root.addEventListener('submit', (e) => {
      e.preventDefault();
      next();
    });

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'back') goStep(Math.max(0, wiz.step - 1));
      if (action === 'goto') goStep(Number(btn.dataset.step));
      if (action === 'earliest') {
        const first = S.earliest(state, { doctorId: btn.dataset.doctor, serviceId: wiz.serviceId });
        if (!first) return;
        Object.assign(wiz, { doctorId: btn.dataset.doctor, date: first.date, time: first.time });
        goStep(3);
      }
      if (action === 'copy') copyRef(btn.dataset.ref);
      if (action === 'ics') saveToCalendar(btn.dataset.ref);
      if (action === 'restart') {
        Object.assign(wiz, { step: 0, serviceId: null, doctorId: null, date: null, time: null, errors: {}, notice: null, done: null, consent: false, anim: 'fwd' });
        renderBooking();
        focusHeading('#step-heading');
      }
    });
  }

  function saveToCalendar(ref) {
    const a = CF.store.findByRef(ref);
    if (!a) return;
    CF.ui.downloadIcs(state, a);
    CF.ui.toast('Calendar file saved — open it to add the visit');
  }

  function countdownPill(a) {
    const c = CF.ui.countdown(state, a);
    if (!c) return '';
    return `<span class="countdown ${c.soon ? 'is-soon' : ''}"><span class="countdown-dot" aria-hidden="true"></span>${h(c.text)}</span>`;
  }

  function copyRef(ref) {
    const done = () => CF.ui.toast(CF.t('ok.copied'));
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ref).then(done, () => CF.ui.toast(ref, 'info'));
    else CF.ui.toast(`Your reference: ${ref}`, 'info');
  }

  /* =============== Manage booking =============== */

  function renderManage() {
    const out = $('#manage-result');
    const errEl = $('#find-error');
    const input = $('#find-ref');
    errEl.hidden = !mg.error;
    errEl.innerHTML = mg.error ? `${icon('alert')}${h(mg.error)}` : '';
    input.setAttribute('aria-invalid', mg.error ? 'true' : 'false');
    $('.input-icon').innerHTML = icon('search');

    const a = mg.apptId && state.appointments.find((x) => x.id === mg.apptId);
    if (!a) {
      out.innerHTML = mg.error ? '' : `
        <div class="empty empty--soft">
          <span class="empty-icon">${icon('calendar')}</span>
          <p class="empty-title">Your booking will appear here</p>
          <p class="muted">Don’t have a booking yet?</p>
          <a class="btn btn--secondary" href="#book">Book an appointment</a>
        </div>`;
      return;
    }

    const past = CF.store.isPast(state, a);
    const active = S.BLOCKING.includes(a.status) && !past;
    const statusNote = {
      pending: 'Waiting for the clinic to approve. This page updates when staff confirm it.',
      confirmed: past ? 'This appointment time has passed.' : 'Your appointment is confirmed.',
      cancelled: 'This appointment was cancelled. You’re welcome to book a new one.',
      completed: 'This appointment has been completed. Thank you for visiting.'
    }[a.status];

    out.innerHTML = `
      <article class="card manage-card ${mg.anim ? 'anim-pop' : ''}" aria-labelledby="mg-title">
        <header class="manage-head">
          <div>
            <p class="ticket-label">Reference</p>
            <h2 id="mg-title" class="ref-code ref-code--sm tnum" tabindex="-1">${h(a.ref)}</h2>
          </div>
          <div class="manage-badges">${CF.ui.statusBadge(a.status)}${CF.ui.requestBadge(a.request)}${active ? countdownPill(a) : ''}</div>
        </header>
        <p class="muted">${h(statusNote)}</p>
        ${summaryRows(a, false)}
        ${a.request ? requestNotice(a) : ''}
        ${mg.sent ? `<div class="callout callout--success" role="status">${icon('check')}<p>${h(CF.t('ok.requestSent'))}</p></div>` : ''}
        ${active && !a.request ? manageActions(a) : ''}
        ${a.status === 'cancelled' || past ? '<a class="btn btn--secondary" href="#book">Book a new appointment</a>' : ''}
        <details class="history">
          <summary>Booking activity</summary>
          <ol>${(a.history || []).slice().reverse().map((x) => `<li><span class="tnum muted small">${h(T.fmtInstant(x.at, state.settings.timezone))}</span> ${h(x.action)}</li>`).join('')}</ol>
        </details>
      </article>`;
    mg.anim = false;
  }

  function requestNotice(a) {
    const r = a.request;
    const pref = r.type === 'reschedule' && r.preferredDate
      ? ` Preferred new time: <strong>${h(T.fmtDate(r.preferredDate))}, ${h(T.fmtTime(r.preferredTime))}</strong>.` : '';
    return `<div class="callout callout--warn">${icon('clock')}<p><strong>${h(CF.t(`request.${r.type}`))}.</strong>${pref} The clinic will contact you and update the status here.</p></div>`;
  }

  function manageActions(a) {
    if (mg.panel === 'cancel') {
      return `<form class="sub-form" data-form="cancel" novalidate>
        <h3 class="sub-title">Ask the clinic to cancel</h3>
        ${reasonSelect()}
        <div class="sub-actions">
          <button type="button" class="btn btn--ghost" data-action="close-panel">Never mind</button>
          <button type="submit" class="btn btn--danger">Send cancellation request</button>
        </div>
      </form>`;
    }
    if (mg.panel === 'reschedule') {
      // Offer every free time except the one the patient already has
      const freeOn = (date) => S.forDay(state, { doctorId: a.doctorId, serviceId: a.serviceId, date, excludeId: a.id })
        .filter((t) => !(date === a.date && t === a.time));
      const days = S.dates(state, { doctorId: a.doctorId, serviceId: a.serviceId, excludeId: a.id })
        .map((d) => ({ date: d.date, count: d.date === a.date ? freeOn(d.date).length : d.count }))
        .filter((d) => d.count > 0);
      if (!mg.date || !days.find((d) => d.date === mg.date)) mg.date = days.length ? days[0].date : null;
      const slots = mg.date ? freeOn(mg.date) : [];
      if (mg.time && !slots.includes(mg.time)) mg.time = null;
      return `<form class="sub-form" data-form="reschedule" novalidate>
        <h3 class="sub-title">Request a new time</h3>
        <p class="muted small">Choose a preferred time with ${h(lk().doctor(a.doctorId).name)}. The clinic confirms the change.</p>
        ${days.length ? `
        <div class="field-row">
          <div class="field">
            <label class="field-label" for="rs-date">Preferred date</label>
            <select id="rs-date" name="rsDate" class="input">${days.map((d) => `<option value="${d.date}" ${d.date === mg.date ? 'selected' : ''}>${h(T.fmtDateLong(d.date))} (${d.count} free)</option>`).join('')}</select>
          </div>
          <div class="field ${mg.errors.time ? 'has-error' : ''}">
            <label class="field-label" for="rs-time">Preferred time</label>
            <select id="rs-time" name="rsTime" class="input" aria-invalid="${mg.errors.time ? 'true' : 'false'}" aria-describedby="rs-time-error">
              <option value="">Select a time</option>
              ${slots.map((t) => `<option value="${t}" ${t === mg.time ? 'selected' : ''}>${h(T.fmtTime(t))}</option>`).join('')}
            </select>
            <p id="rs-time-error" class="field-error" ${mg.errors.time ? '' : 'hidden'}>${icon('alert')}${h(mg.errors.time || '')}</p>
          </div>
        </div>` : '<p class="callout callout--warn">No other times are open in the next 3 weeks. You can still send the request and the clinic will call you.</p>'}
        ${reasonSelect()}
        <div class="sub-actions">
          <button type="button" class="btn btn--ghost" data-action="close-panel">Never mind</button>
          <button type="submit" class="btn btn--primary">Send request</button>
        </div>
      </form>`;
    }
    return `<div class="manage-actions">
      <button type="button" class="btn btn--secondary" data-action="open-panel" data-panel="reschedule">${icon('repeat')}Request a new time</button>
      <button type="button" class="btn btn--ghost btn--danger-text" data-action="open-panel" data-panel="cancel">${icon('x')}Request cancellation</button>
      <button type="button" class="btn btn--ghost" data-action="ics" data-ref="${h(a.ref)}">${icon('calendar')}Add to calendar</button>
    </div>`;
  }

  function reasonSelect() {
    return `<div class="field">
      <label class="field-label" for="rs-reason">Reason <span class="muted small">(optional)</span></label>
      <select id="rs-reason" name="reason" class="input">
        <option value="">Prefer not to say</option>
        ${REASONS.map((r) => `<option ${r === mg.reason ? 'selected' : ''}>${h(r)}</option>`).join('')}
      </select>
    </div>`;
  }

  function findBooking(raw, silent) {
    const ref = CF.store.normalizeRef(raw);
    Object.assign(mg, { apptId: null, panel: null, sent: null, errors: {} });
    if (!ref) {
      mg.error = CF.t('err.refFormat');
    } else {
      const a = CF.store.findByRef(ref);
      mg.error = a ? '' : CF.t('err.notFound');
      mg.apptId = a ? a.id : null;
      mg.anim = !!a;
      mg.ref = ref;
      $('#find-ref').value = ref;
    }
    renderManage();
    if (mg.error && !silent) $('#find-ref').focus();
    else if (mg.apptId) $('#mg-title').focus({ preventScroll: silent });
  }

  function bindManage() {
    $('#find-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#find-ref').value;
      if (location.hash !== `#manage/${CF.store.normalizeRef(v)}`) history.replaceState(null, '', `#manage${CF.store.normalizeRef(v) ? `/${CF.store.normalizeRef(v)}` : ''}`);
      findBooking(v);
    });
    $('#find-ref').addEventListener('input', () => {
      if (mg.error) { mg.error = ''; renderManage(); }
    });

    const out = $('#manage-result');
    out.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'open-panel') {
        Object.assign(mg, { panel: btn.dataset.panel, sent: null, errors: {}, time: null, reason: '' });
        renderManage();
        const first = $('.sub-form select', out);
        if (first) first.focus();
      }
      if (btn.dataset.action === 'close-panel') {
        mg.panel = null;
        renderManage();
      }
      if (btn.dataset.action === 'ics') saveToCalendar(btn.dataset.ref);
    });
    out.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'rsDate') { mg.date = t.value; mg.time = null; renderManage(); $('#rs-date').focus(); }
      if (t.name === 'rsTime') { mg.time = t.value; mg.errors = {}; }
      if (t.name === 'reason') mg.reason = t.value;
    });
    out.addEventListener('submit', (e) => {
      e.preventDefault();
      const kind = e.target.dataset.form;
      const req = { type: kind, reason: mg.reason || null };
      if (kind === 'reschedule' && $('#rs-time', out)) {
        if (!mg.time) {
          mg.errors = { time: 'Choose a preferred time, or pick another date.' };
          renderManage();
          $('#rs-time').focus();
          return;
        }
        Object.assign(req, { preferredDate: mg.date, preferredTime: mg.time });
      }
      const res = CF.store.requestChange(mg.apptId, req);
      if (!res.ok) { CF.ui.toast('This booking can no longer be changed online. Please call the clinic.', 'error'); return; }
      mg.panel = null;
      mg.sent = true;
      renderManage();
      CF.ui.toast('Request sent to the clinic');
    });
  }

  /* =============== Routing & boot =============== */

  function applyRoute() {
    const hash = location.hash.replace('#', '');
    const [name, param] = hash.split('/');
    route = name === 'manage' ? 'manage' : 'book';
    $('#view-book').hidden = route !== 'book';
    $('#view-manage').hidden = route !== 'manage';
    $$('[data-route]').forEach((a) => {
      if (a.dataset.route === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = route === 'manage' ? 'Manage booking · ClinicFlow demo' : 'Book an appointment · ClinicFlow demo';
    if (route === 'manage') {
      if (param) findBooking(param, true);
      else renderManage();
    }
    window.scrollTo(0, 0);
  }

  function renderAll() {
    state = CF.store.load();
    renderHero();
    renderInfo();
    renderBooking();
    if (route === 'manage') renderManage();
  }

  function boot() {
    CF.applyI18n();
    state = CF.store.load();
    bindBooking();
    bindManage();
    CF.ui.bindDemoReset();
    $$('[data-icon]').forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="scroll-book"], [data-action="hero-book"], [data-action="help"]');
      if (!btn) return;
      if (btn.dataset.action === 'help') return helpDialog();
      if (btn.dataset.action === 'hero-book') {
        const first = S.earliest(state, { doctorId: btn.dataset.doctor, serviceId: btn.dataset.service });
        if (!first) return;
        Object.assign(wiz, { serviceId: btn.dataset.service, doctorId: btn.dataset.doctor, date: first.date, time: first.time, done: null });
        goStep(3);
      }
      scrollToBooking();
    });
    wiz.anim = 'fwd';
    renderAll();
    applyRoute();
    CF.motion.reveal($$('.info-card'));
    CF.motion.reveal($$('.how-step'));
    CF.motion.pauseOffscreen($('.hero'));
    window.addEventListener('hashchange', applyRoute);
    CF.store.subscribe(renderAll);
    // Keep "open now", countdowns and past-slot filtering fresh
    setInterval(() => {
      state = CF.store.load();
      renderHero();
      if (route === 'manage' && mg.apptId && !mg.panel) renderManage();
    }, 60000);
    CF.ui.storageWarning();
  }

  boot();
})();
