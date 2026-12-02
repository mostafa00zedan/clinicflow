const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, createStorage, nextWorkingDate } = require('./load-app');

const patient = { patientName: 'Test Patient', phone: '010 1234 5678', consent: true };

function setup() {
  const app = loadApp();
  const { CF } = app;
  const state = CF.store.load();
  const date = nextWorkingDate(CF, state, 'd-salma');
  const base = { doctorId: 'd-salma', serviceId: 's-gp', date };
  const slots = CF.slots.forDay(state, base);
  return Object.assign(app, { base, slots, freeSlot: slots[slots.length - 1] });
}

test('time helpers', () => {
  const { CF } = loadApp();
  assert.equal(CF.time.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(CF.time.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(CF.time.weekday('2026-10-30'), 5); // Friday
  assert.equal(CF.time.toHHMM(CF.time.toMin('09:05') + 70), '10:15');
});

test('slots fit inside doctor availability and clinic hours, stepping by service duration', () => {
  const { CF, base, slots } = setup();
  const state = CF.store.load();
  const doctor = state.doctors.find((d) => d.id === 'd-salma');
  const win = doctor.availability[CF.time.weekday(base.date)];
  const duration = state.services.find((s) => s.id === 's-gp').duration;
  assert.ok(slots.length > 0);
  slots.forEach((t) => {
    assert.ok(CF.time.toMin(t) >= CF.time.toMin(win.start));
    assert.ok(CF.time.toMin(t) + duration <= CF.time.toMin(win.end));
    assert.equal((CF.time.toMin(t) - CF.time.toMin(win.start)) % duration, 0);
  });
});

test('no slots on days the doctor or clinic is closed, and none in the past', () => {
  const { CF } = setup();
  const state = CF.store.load();
  const today = CF.time.nowParts(state.settings.timezone);
  // Friday: clinic closed
  let friday = today.date;
  while (CF.time.weekday(friday) !== 5) friday = CF.time.addDays(friday, 1);
  assert.equal(CF.slots.forDay(state, { doctorId: 'd-salma', serviceId: 's-gp', date: friday }).length, 0);
  // Yesterday: always empty
  assert.equal(CF.slots.forDay(state, { doctorId: 'd-salma', serviceId: 's-gp', date: CF.time.addDays(today.date, -1) }).length, 0);
  // Today: everything starts after now + lead time
  const todays = CF.slots.forDay(state, { doctorId: 'd-salma', serviceId: 's-gp', date: today.date });
  todays.forEach((t) => assert.ok(CF.time.toMin(t) >= today.minutes + CF.config.MIN_LEAD_MINUTES));
});

test('a doctor is never offered for a service they do not provide', () => {
  const { CF, base } = setup();
  assert.equal(CF.slots.forDay(CF.store.load(), Object.assign({}, base, { serviceId: 's-dental' })).length, 0);
});

test('patient details are validated', () => {
  const { CF, base, freeSlot } = setup();
  const res = CF.store.createBooking(Object.assign({}, base, { time: freeSlot, patientName: 'A', phone: 'abc', consent: false }));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'validation');
  assert.equal(Object.keys(res.errors).sort().join(','), 'consent,patientName,phone');
});

test('booking in auto-confirm mode is confirmed and the slot cannot be booked twice', () => {
  const { CF, base, freeSlot } = setup();
  const first = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot }));
  assert.equal(first.ok, true);
  assert.equal(first.appt.status, 'confirmed');
  assert.match(first.appt.ref, /^CF-[2-9A-HJ-NP-Z]{6}$/);
  assert.ok(!CF.slots.forDay(CF.store.load(), base).includes(freeSlot), 'slot should no longer be offered');

  const second = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot }));
  assert.equal(second.ok, false);
  assert.equal(second.code, 'slot_taken');
});

test('overlapping services with different durations also block each other', () => {
  const { CF, base, slots } = setup();
  const res = CF.store.createBooking(Object.assign({}, base, patient, { time: slots[0] })); // 20 min GP
  assert.ok(res.ok);
  const follow = CF.slots.forDay(CF.store.load(), Object.assign({}, base, { serviceId: 's-follow' })); // 15 min grid
  const start = CF.time.toMin(slots[0]);
  follow.forEach((t) => {
    const m = CF.time.toMin(t);
    assert.ok(m + 15 <= start || m >= start + 20, `${t} overlaps the booked ${slots[0]}`);
  });
});

test('staff-approval mode creates pending bookings that still hold the slot', () => {
  const { CF, base, freeSlot } = setup();
  CF.store.updateSettings({ autoConfirm: false });
  const res = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot }));
  assert.equal(res.appt.status, 'pending');
  assert.ok(!CF.slots.forDay(CF.store.load(), base).includes(freeSlot));
  CF.store.setStatus(res.appt.id, 'confirmed');
  assert.equal(CF.store.findByRef(res.appt.ref).status, 'confirmed');
});

test('cancelling frees the slot; rescheduling moves it', () => {
  const { CF, base, slots } = setup();
  const a = CF.store.createBooking(Object.assign({}, base, patient, { time: slots[0] })).appt;
  CF.store.setStatus(a.id, 'cancelled');
  assert.ok(CF.slots.forDay(CF.store.load(), base).includes(slots[0]));

  const b = CF.store.createBooking(Object.assign({}, base, patient, { time: slots[1] })).appt;
  const moved = CF.store.reschedule(b.id, { doctorId: base.doctorId, date: base.date, time: slots[2] });
  assert.ok(moved.ok);
  const after = CF.slots.forDay(CF.store.load(), base);
  assert.ok(after.includes(slots[1]), 'old time is free again');
  assert.ok(!after.includes(slots[2]), 'new time is taken');
});

test('reschedule refuses a taken time', () => {
  const { CF, base, slots } = setup();
  CF.store.createBooking(Object.assign({}, base, patient, { time: slots[0] }));
  const b = CF.store.createBooking(Object.assign({}, base, patient, { time: slots[1] })).appt;
  const res = CF.store.reschedule(b.id, { doctorId: base.doctorId, date: base.date, time: slots[0] });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'slot_taken');
});

test('patients can request changes only on active, future bookings', () => {
  const { CF, base, freeSlot } = setup();
  const a = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot })).appt;
  assert.ok(CF.store.requestChange(a.id, { type: 'cancel', reason: 'Travel' }).ok);
  assert.equal(CF.store.findByRef(a.ref).request.type, 'cancel');
  CF.store.setStatus(a.id, 'cancelled');
  assert.equal(CF.store.requestChange(a.id, { type: 'cancel' }).ok, false);
});

test('demo reminder queue never marks anything as sent and carries no clinical detail', () => {
  const { CF, base, freeSlot } = setup();
  const a = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot })).appt;
  CF.store.setStatus(a.id, 'cancelled');
  const state = CF.store.load();
  const statuses = new Set(state.reminders.map((r) => r.status));
  assert.equal([...statuses].filter((s) => !['queued', 'withdrawn'].includes(s)).length, 0);
  const mine = state.reminders.filter((r) => r.apptId === a.id);
  assert.ok(mine.some((r) => r.kind === 'cancelled' && r.status === 'queued'));
  assert.ok(mine.filter((r) => r.kind !== 'cancelled').every((r) => r.status === 'withdrawn'));
  state.services.forEach((s) => mine.forEach((r) => assert.ok(!r.text.includes(s.name), 'service name leaked into message')));
});

test('data persists in storage and survives a reload', () => {
  const storage = createStorage();
  const first = loadApp({ storage });
  const state = first.CF.store.load();
  const date = nextWorkingDate(first.CF, state, 'd-salma');
  const time = first.CF.slots.forDay(state, { doctorId: 'd-salma', serviceId: 's-gp', date }).pop();
  const ref = first.CF.store.createBooking({ doctorId: 'd-salma', serviceId: 's-gp', date, time, ...patient }).appt.ref;

  const second = loadApp({ storage });
  const found = second.CF.store.findByRef(ref);
  assert.ok(found, 'booking found after reload');
  assert.ok(!second.CF.slots.forDay(second.CF.store.load(), { doctorId: 'd-salma', serviceId: 's-gp', date }).includes(time));
});

test('reference input is normalised', () => {
  const { CF } = loadApp();
  assert.equal(CF.store.normalizeRef(' cf-7k2m9q '), 'CF-7K2M9Q');
  assert.equal(CF.store.normalizeRef('7k2m9q'), 'CF-7K2M9Q');
  assert.equal(CF.store.normalizeRef('CF-123'), null);
});

test('calendar file uses the clinic timezone and excludes phone numbers', () => {
  const { CF, base, freeSlot } = setup();
  const a = CF.store.createBooking(Object.assign({}, base, patient, { time: freeSlot })).appt;
  const ics = CF.ui.buildIcs(CF.store.load(), a);
  assert.match(ics, /DTSTART;TZID=Africa\/Cairo:\d{8}T\d{6}/);
  assert.ok(ics.includes(a.ref));
  assert.ok(!ics.includes('1234'), 'phone number must not be in the calendar file');
  assert.ok(ics.includes('\r\n'));
});

test('countdown wording', () => {
  const { CF } = loadApp();
  const state = CF.store.load();
  const now = CF.time.nowParts(state.settings.timezone);
  const at = (days, minutes) => ({ date: CF.time.addDays(now.date, days), time: CF.time.toHHMM(minutes), duration: 20 });
  const safe = Math.min(Math.max(now.minutes, 60), 22 * 60); // keep test times inside the same day
  assert.equal(CF.ui.countdown(state, at(3, now.minutes)).text, 'In 3 days');
  assert.equal(CF.ui.countdown(state, at(1, now.minutes)).text, 'In 1 day');
  assert.equal(CF.ui.countdown(state, at(-2, safe)), null);
});
