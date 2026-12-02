// Loads the browser scripts into an isolated Node VM context with a fake localStorage,
// so the booking logic can be tested without a browser or any dependencies.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SCRIPTS = ['config', 'time', 'strings', 'slots', 'data', 'store', 'ui'];

function createStorage(initial) {
  const data = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    dump: () => Object.fromEntries(data)
  };
}

function loadApp(options) {
  const opts = options || {};
  const localStorage = opts.storage || createStorage();
  const ctx = {
    console, Intl, Date, Math, JSON, setTimeout, clearTimeout,
    localStorage,
    addEventListener() {},
    matchMedia: () => ({ matches: false })
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  SCRIPTS.forEach((name) => {
    const file = path.join(__dirname, '..', 'js', `${name}.js`);
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  });
  if (opts.timezone) ctx.CF.config.DEFAULT_TIMEZONE = opts.timezone;
  return { CF: ctx.CF, storage: localStorage };
}

// Next date (from tomorrow) on which the doctor works, so tests never depend on the current time of day
function nextWorkingDate(CF, state, doctorId) {
  const doctor = state.doctors.find((d) => d.id === doctorId);
  const today = CF.time.nowParts(state.settings.timezone).date;
  for (let i = 1; i < 14; i++) {
    const date = CF.time.addDays(today, i);
    if (doctor.availability[CF.time.weekday(date)] && state.clinic.hours[CF.time.weekday(date)]) return date;
  }
  throw new Error('no working day found');
}

module.exports = { loadApp, createStorage, nextWorkingDate };
