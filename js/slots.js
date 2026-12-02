/*
 * Slot generation.
 * A slot is offered only when it:
 *  - fits inside the doctor's weekly availability AND the clinic's opening hours for that weekday,
 *  - starts at least MIN_LEAD_MINUTES from now (clinic timezone) — so no past times,
 *  - does not overlap a pending or confirmed appointment for the same doctor.
 * Slots step by the service duration, starting from the doctor's start time.
 */
(function () {
  const T = CF.time;
  const BLOCKING = ['pending', 'confirmed'];

  function windowFor(state, doctor, date) {
    const dow = T.weekday(date);
    const avail = doctor.availability[dow];
    const hours = state.clinic.hours[dow];
    if (!avail || !hours) return null;
    const start = Math.max(T.toMin(avail.start), T.toMin(hours.open));
    const end = Math.min(T.toMin(avail.end), T.toMin(hours.close));
    return end > start ? { start, end } : null;
  }

  function forDay(state, o) {
    const doctor = state.doctors.find((d) => d.id === o.doctorId);
    const service = state.services.find((s) => s.id === o.serviceId);
    if (!doctor || !service || !doctor.active || !service.active) return [];
    if (!doctor.serviceIds.includes(service.id)) return [];
    const win = windowFor(state, doctor, o.date);
    if (!win) return [];

    let minStart = -1;
    if (!o.ignoreNow) {
      const now = T.nowParts(state.settings.timezone);
      if (o.date < now.date) return [];
      if (o.date === now.date) minStart = now.minutes + CF.config.MIN_LEAD_MINUTES;
    }

    const busy = state.appointments
      .filter((a) => a.doctorId === doctor.id && a.date === o.date && BLOCKING.includes(a.status) && a.id !== o.excludeId)
      .map((a) => [T.toMin(a.time), T.toMin(a.time) + a.duration]);

    const dur = service.duration;
    const out = [];
    for (let t = win.start; t + dur <= win.end; t += dur) {
      if (t < minStart) continue;
      if (busy.some(([s, e]) => t < e && s < t + dur)) continue;
      out.push(T.toHHMM(t));
    }
    return out;
  }

  function isAvailable(state, o) {
    return forDay(state, o).includes(o.time);
  }

  // Dates in the booking window with their available slot counts
  function dates(state, o) {
    const today = T.nowParts(state.settings.timezone).date;
    const days = o.days || CF.config.BOOKING_WINDOW_DAYS;
    const out = [];
    for (let i = 0; i < days; i++) {
      const date = T.addDays(today, i);
      out.push({ date, count: forDay(state, Object.assign({}, o, { date })).length });
    }
    return out;
  }

  function earliest(state, o) {
    const d = dates(state, o).find((x) => x.count > 0);
    if (!d) return null;
    return { date: d.date, time: forDay(state, Object.assign({}, o, { date: d.date }))[0] };
  }

  function period(hhmm) {
    const m = T.toMin(hhmm);
    if (m < 12 * 60) return 'morning';
    if (m < 17 * 60) return 'afternoon';
    return 'evening';
  }

  CF.slots = { forDay, isAvailable, dates, earliest, period, windowFor, BLOCKING };
})();
