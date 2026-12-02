/*
 * Demo data store backed by localStorage.
 * Every write re-reads storage first, so two open tabs can't double-book the same slot.
 * NOTE: browser storage is not a secure place for real patient data — this is a prototype only.
 */
(function () {
  const C = CF.config;
  const T = CF.time;
  const listeners = [];
  let memory = null;
  let storageOk = true;

  function read() {
    try {
      const raw = localStorage.getItem(C.STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      storageOk = false;
      return memory;
    }
  }

  function write(state) {
    memory = state;
    try {
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      storageOk = false;
    }
  }

  function load() {
    let s = read();
    if (!s || s.version !== C.DATA_VERSION) {
      s = CF.data.createSeed();
      write(s);
    }
    return s;
  }

  function emit() {
    listeners.forEach((fn) => fn());
  }

  function subscribe(fn) {
    listeners.push(fn);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === C.STORAGE_KEY) emit();
  });

  function mutate(fn) {
    const s = load();
    const result = fn(s);
    write(s);
    emit();
    return result;
  }

  function reset() {
    try { localStorage.removeItem(C.STORAGE_KEY); } catch (e) { /* ignore */ }
    memory = null;
    load();
    emit();
  }

  function nextId(state, prefix) {
    state.seq = (state.seq || 1) + 1;
    return `${prefix}-${Date.now().toString(36)}-${state.seq}`;
  }

  // Reference numbers avoid look-alike characters (0/O, 1/I/L)
  const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function makeRef(state) {
    let ref;
    do {
      ref = 'CF-';
      for (let i = 0; i < 6; i++) ref += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
    } while (state.appointments.some((a) => a.ref === ref));
    return ref;
  }

  function normalizeRef(input) {
    const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const body = raw.startsWith('CF') ? raw.slice(2) : raw;
    return body.length === 6 ? `CF-${body}` : null;
  }

  function now(state) {
    return T.nowParts((state || load()).settings.timezone);
  }

  function isPast(state, appt) {
    const n = now(state);
    return appt.date < n.date || (appt.date === n.date && T.toMin(appt.time) + appt.duration <= n.minutes);
  }

  function lookup(state) {
    return {
      service: (id) => state.services.find((s) => s.id === id),
      doctor: (id) => state.doctors.find((d) => d.id === id)
    };
  }

  /* ---------- Demo reminder queue (never sends anything) ---------- */

  function reminderText(state, appt, kind) {
    const doctor = lookup(state).doctor(appt.doctorId);
    const first = appt.patientName.split(' ')[0];
    const when = `${T.fmtDate(appt.date)} at ${T.fmtTime(appt.time)}`;
    const clinic = state.clinic.name;
    switch (kind) {
      case 'received': return `Hi ${first}, ${clinic} received your booking request for ${when} with ${doctor.name}. We’ll confirm shortly. Ref ${appt.ref}.`;
      case 'confirmed': return `Hi ${first}, your appointment at ${clinic} with ${doctor.name} is confirmed for ${when}. Ref ${appt.ref}.`;
      case 'reminder': return `Reminder: you have an appointment at ${clinic} tomorrow, ${when}. Reply to this number if you need to change it. Ref ${appt.ref}.`;
      case 'rescheduled': return `Hi ${first}, your appointment at ${clinic} has moved to ${when} with ${doctor.name}. Ref ${appt.ref}.`;
      case 'cancelled': return `Hi ${first}, your appointment at ${clinic} on ${when} has been cancelled. Ref ${appt.ref}.`;
      default: return '';
    }
  }

  const KIND_LABEL = {
    received: 'Booking received', confirmed: 'Confirmation', reminder: 'Day-before reminder',
    rescheduled: 'Reschedule notice', cancelled: 'Cancellation notice'
  };

  function pushReminder(state, appt, kind, sendAt) {
    state.reminders.push({
      id: nextId(state, 'r'), apptId: appt.id, ref: appt.ref, kind, label: KIND_LABEL[kind],
      channel: 'WhatsApp (demo)', to: appt.phone, sendAt,
      text: reminderText(state, appt, kind), status: 'queued', createdAt: new Date().toISOString()
    });
  }

  function withdrawReminders(state, apptId) {
    state.reminders.forEach((r) => {
      if (r.apptId === apptId && r.status === 'queued') r.status = 'withdrawn';
    });
  }

  // kind: received | confirmed | rescheduled | cancelled
  function queueFor(state, appt, kind) {
    const n = now(state);
    const nowKey = `${n.date} ${T.toHHMM(n.minutes)}`;
    if (kind !== 'received') withdrawReminders(state, appt.id);
    pushReminder(state, appt, kind, nowKey);
    if (kind === 'confirmed' || kind === 'rescheduled') {
      const dayBefore = `${T.addDays(appt.date, -1)} ${appt.time}`;
      if (dayBefore > nowKey) pushReminder(state, appt, 'reminder', dayBefore);
    }
  }

  function clearReminders() {
    mutate((s) => { s.reminders = []; });
  }

  /* ---------- Validation ---------- */

  function validatePatient(input) {
    const errors = {};
    const name = String(input.patientName || '').trim().replace(/\s+/g, ' ');
    const phone = String(input.phone || '').trim();
    const digits = phone.replace(/\D/g, '');
    if (name.length < 2 || name.length > 80) errors.patientName = CF.t('err.name');
    if (!/^\+?[\d\s\-()]+$/.test(phone) || digits.length < 8 || digits.length > 15) errors.phone = CF.t('err.phone');
    if (!input.consent) errors.consent = CF.t('err.consent');
    return { errors, name, phone };
  }

  /* ---------- Appointment operations ---------- */

  function history(appt, action) {
    appt.history = appt.history || [];
    appt.history.push({ at: new Date().toISOString(), action });
  }

  function createBooking(input) {
    const v = validatePatient(input);
    if (Object.keys(v.errors).length) return { ok: false, code: 'validation', errors: v.errors };
    return mutate((s) => {
      const service = lookup(s).service(input.serviceId);
      if (!CF.slots.isAvailable(s, input)) return { ok: false, code: 'slot_taken' };
      const status = s.settings.autoConfirm ? 'confirmed' : 'pending';
      const at = new Date().toISOString();
      const appt = {
        id: nextId(s, 'a'), ref: makeRef(s),
        serviceId: input.serviceId, doctorId: input.doctorId, date: input.date, time: input.time,
        duration: service.duration, patientName: v.name, phone: v.phone,
        status, createdAt: at, consentAt: at, request: null,
        history: [{ at, action: status === 'confirmed' ? 'Booked online · auto-confirmed' : 'Booked online · awaiting approval' }]
      };
      s.appointments.push(appt);
      queueFor(s, appt, status === 'confirmed' ? 'confirmed' : 'received');
      return { ok: true, appt };
    });
  }

  function findByRef(ref) {
    const s = load();
    return s.appointments.find((a) => a.ref === ref) || null;
  }

  function setStatus(id, status) {
    return mutate((s) => {
      const a = s.appointments.find((x) => x.id === id);
      if (!a) return { ok: false };
      a.status = status;
      if (status === 'cancelled') {
        a.request = null;
        history(a, 'Cancelled by clinic');
        queueFor(s, a, 'cancelled');
      } else if (status === 'confirmed') {
        history(a, 'Confirmed by clinic');
        queueFor(s, a, 'confirmed');
      } else if (status === 'completed') {
        a.request = null;
        history(a, 'Marked completed');
        withdrawReminders(s, a.id);
      }
      return { ok: true, appt: a };
    });
  }

  function reschedule(id, change) {
    return mutate((s) => {
      const a = s.appointments.find((x) => x.id === id);
      if (!a) return { ok: false };
      const ok = CF.slots.isAvailable(s, {
        doctorId: change.doctorId, serviceId: a.serviceId, date: change.date, time: change.time, excludeId: a.id
      });
      if (!ok) return { ok: false, code: 'slot_taken' };
      const from = `${T.fmtDate(a.date)} ${T.fmtTime(a.time)}`;
      Object.assign(a, { doctorId: change.doctorId, date: change.date, time: change.time, request: null });
      if (a.status === 'pending') a.status = 'confirmed';
      history(a, `Rescheduled from ${from}`);
      queueFor(s, a, 'rescheduled');
      return { ok: true, appt: a };
    });
  }

  function requestChange(id, request) {
    return mutate((s) => {
      const a = s.appointments.find((x) => x.id === id);
      if (!a || !CF.slots.BLOCKING.includes(a.status) || isPast(s, a)) return { ok: false };
      a.request = Object.assign({ at: new Date().toISOString() }, request);
      history(a, request.type === 'cancel' ? 'Patient requested cancellation' : 'Patient requested a new time');
      return { ok: true, appt: a };
    });
  }

  function dismissRequest(id) {
    return mutate((s) => {
      const a = s.appointments.find((x) => x.id === id);
      if (!a) return { ok: false };
      a.request = null;
      history(a, 'Patient request dismissed by clinic');
      return { ok: true };
    });
  }

  /* ---------- Settings ---------- */

  function updateSettings(patch) {
    return mutate((s) => { Object.assign(s.settings, patch); return { ok: true }; });
  }

  function saveServices(services) {
    return mutate((s) => { s.services = services; return { ok: true }; });
  }

  function saveDoctor(doctor) {
    return mutate((s) => {
      const i = s.doctors.findIndex((d) => d.id === doctor.id);
      if (i >= 0) s.doctors[i] = doctor; else s.doctors.push(doctor);
      return { ok: true };
    });
  }

  CF.store = {
    load, subscribe, reset, mutate, makeRef, normalizeRef, now, isPast, lookup, nextId,
    queueFor, clearReminders, validatePatient,
    createBooking, findByRef, setStatus, reschedule, requestChange, dismissRequest,
    updateSettings, saveServices, saveDoctor,
    storageAvailable: () => storageOk
  };
})();
