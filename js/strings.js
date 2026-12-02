/*
 * UI strings rendered from JavaScript. Keep user-facing copy here (not inline in logic)
 * so an Arabic dictionary (with CF.config.DIR = 'rtl') can be added later.
 * Static HTML text carries matching data-i18n keys; applyI18n() swaps them when a key exists.
 */
(function () {
  const dict = {
    en: {
      'status.pending': 'Pending approval',
      'status.confirmed': 'Confirmed',
      'status.cancelled': 'Cancelled',
      'status.completed': 'Completed',
      'request.cancel': 'Cancellation requested',
      'request.reschedule': 'Reschedule requested',
      'period.morning': 'Morning',
      'period.afternoon': 'Afternoon',
      'period.evening': 'Evening',
      'clinic.openNow': 'Open now · closes {time}',
      'clinic.closedOpensAt': 'Closed · opens {day} {time}',
      'clinic.closed': 'Closed',
      'common.min': '{n} min',
      'common.today': 'Today',
      'common.tomorrow': 'Tomorrow',
      'common.slots': '{n} times',
      'common.noSlots': 'Full',
      'err.name': 'Please enter the patient’s full name (at least 2 characters).',
      'err.phone': 'Enter a valid phone number, e.g. 010 1234 5678 or +20 10 1234 5678.',
      'err.consent': 'Please confirm you agree to how booking details are handled.',
      'err.slotTaken': 'Sorry, that time was just booked by someone else. Please choose another time.',
      'err.notFound': 'We couldn’t find a booking with that reference. Check the code and try again — it looks like CF-7K2M9Q.',
      'err.refFormat': 'Enter the reference from your confirmation, e.g. CF-7K2M9Q.',
      'err.storage': 'Browser storage is unavailable, so changes will be lost when you refresh.',
      'err.chooseTime': 'Choose a time to continue.',
      'ok.copied': 'Reference copied',
      'ok.requestSent': 'Request sent to the clinic. They’ll update your booking status here.',
      'ok.reset': 'Demo data reset',
      'reminder.notConnected': 'Not sent — demo only',
      'reminder.cancelled': 'Withdrawn'
    }
  };

  function t(key, vars) {
    const lang = CF.config.LANG;
    let s = (dict[lang] && dict[lang][key]) || dict.en[key] || key;
    if (vars) Object.keys(vars).forEach((k) => { s = s.replace(`{${k}}`, vars[k]); });
    return s;
  }

  function applyI18n(root) {
    document.documentElement.lang = CF.config.LANG;
    document.documentElement.dir = CF.config.DIR;
    if (CF.config.LANG === 'en') return; // English copy already lives in the HTML
    (root || document).querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (dict[CF.config.LANG] && dict[CF.config.LANG][k]) el.textContent = dict[CF.config.LANG][k];
    });
  }

  CF.strings = dict;
  CF.t = t;
  CF.applyI18n = applyI18n;
})();
