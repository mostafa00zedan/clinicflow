/*
 * Sample clinic data. Everything here is fictional.
 * Appointments are generated relative to "today" (clinic timezone) so the demo always looks current.
 */
(function () {
  const T = CF.time;
  const day = (start, end) => ({ start, end });

  function baseState() {
    return {
      version: CF.config.DATA_VERSION,
      settings: {
        timezone: CF.config.DEFAULT_TIMEZONE,
        autoConfirm: true
      },
      clinic: {
        name: 'Nile Family Clinic',
        tagline: 'Family medicine, children’s care and dentistry in the heart of Zamalek.',
        address: '14 Brazil Street, Zamalek, Cairo',
        landmark: 'Second floor, above the pharmacy · lift access',
        phone: '+20 100 000 0000',
        // 0 = Sunday ... 6 = Saturday. Friday closed.
        hours: {
          0: { open: '09:00', close: '21:00' },
          1: { open: '09:00', close: '21:00' },
          2: { open: '09:00', close: '21:00' },
          3: { open: '09:00', close: '21:00' },
          4: { open: '09:00', close: '21:00' },
          5: null,
          6: { open: '10:00', close: '18:00' }
        }
      },
      services: [
        { id: 's-gp', name: 'General consultation', duration: 20, description: 'A standard visit with a family doctor.', active: true },
        { id: 's-follow', name: 'Follow-up visit', duration: 15, description: 'A short visit after a previous appointment.', active: true },
        { id: 's-child', name: 'Child wellness check', duration: 30, description: 'Routine growth and development visit for children.', active: true },
        { id: 's-vacc', name: 'Vaccination appointment', duration: 15, description: 'Scheduled vaccinations for children and adults.', active: true },
        { id: 's-dental', name: 'Dental check-up & cleaning', duration: 45, description: 'Routine dental check-up with a hygienist clean.', active: true }
      ],
      doctors: [
        {
          id: 'd-salma', name: 'Dr. Salma Hassan', specialty: 'Family medicine', initials: 'SH', tone: 1,
          serviceIds: ['s-gp', 's-follow', 's-vacc'], active: true,
          availability: { 0: day('09:00', '15:00'), 1: day('09:00', '15:00'), 2: day('09:00', '15:00'), 3: day('09:00', '15:00'), 4: day('09:00', '13:00'), 5: null, 6: day('10:00', '14:00') }
        },
        {
          id: 'd-karim', name: 'Dr. Karim Mostafa', specialty: 'Paediatrics', initials: 'KM', tone: 2,
          serviceIds: ['s-child', 's-vacc', 's-follow'], active: true,
          availability: { 0: day('14:00', '21:00'), 1: null, 2: day('14:00', '21:00'), 3: null, 4: day('14:00', '21:00'), 5: null, 6: day('10:00', '18:00') }
        },
        {
          id: 'd-nour', name: 'Dr. Nour Adel', specialty: 'Dentistry', initials: 'NA', tone: 3,
          serviceIds: ['s-dental'], active: true,
          availability: { 0: null, 1: day('12:00', '20:15'), 2: null, 3: day('12:00', '20:15'), 4: day('12:00', '18:00'), 5: null, 6: day('10:00', '16:00') }
        },
        {
          id: 'd-youssef', name: 'Dr. Youssef Farid', specialty: 'Family medicine', initials: 'YF', tone: 4,
          serviceIds: ['s-gp', 's-follow'], active: true,
          availability: { 0: day('15:00', '21:00'), 1: day('15:00', '21:00'), 2: day('15:00', '21:00'), 3: day('15:00', '21:00'), 4: null, 5: null, 6: null }
        }
      ],
      appointments: [],
      reminders: [],
      seq: 1
    };
  }

  const SAMPLE = [
    // [dayOffset, doctorId, serviceId, slotIndex, patientName, phone, status, request]
    [-4, 'd-salma', 's-gp', 2, 'Mariam Ali', '+20 100 555 0101', 'completed'],
    [-3, 'd-nour', 's-dental', 1, 'Omar Khaled', '+20 111 555 0102', 'completed'],
    [-2, 'd-karim', 's-child', 3, 'Hana Ibrahim', '+20 122 555 0103', 'cancelled'],
    [-1, 'd-youssef', 's-follow', 4, 'Ahmed Samir', '+20 100 555 0104', 'completed'],
    [0, 'd-salma', 's-gp', 1, 'Laila Fathy', '+20 101 555 0105', 'auto'],
    [0, 'd-salma', 's-follow', 9, 'Tarek Youssef', '+20 112 555 0106', 'auto'],
    [0, 'd-karim', 's-vacc', 6, 'Nadia Mahmoud', '+20 120 555 0107', 'auto'],
    [0, 'd-youssef', 's-gp', 8, 'Mostafa Gamal', '+20 106 555 0108', 'pending'],
    [0, 'd-nour', 's-dental', 3, 'Rana Adel', '+20 155 555 0109', 'auto'],
    [1, 'd-nour', 's-dental', 2, 'Ziad Hossam', '+20 100 555 0110', 'confirmed'],
    [1, 'd-salma', 's-vacc', 4, 'Salma Nabil', '+20 111 555 0111', 'confirmed', 'reschedule'],
    [2, 'd-karim', 's-child', 1, 'Yara Mansour', '+20 122 555 0112', 'pending'],
    [3, 'd-youssef', 's-gp', 2, 'Tamer Ezzat', '+20 101 555 0113', 'confirmed', 'cancel'],
    [4, 'd-salma', 's-gp', 5, 'Dina Raafat', '+20 109 555 0114', 'confirmed'],
    [6, 'd-karim', 's-follow', 3, 'Karim Lotfy', '+20 128 555 0115', 'confirmed']
  ];

  function createSeed() {
    const state = baseState();
    const today = T.nowParts(state.settings.timezone);

    SAMPLE.forEach((row, i) => {
      const [offset, doctorId, serviceId, slotIndex, name, phone, statusHint, request] = row;
      const doctor = state.doctors.find((d) => d.id === doctorId);
      const service = state.services.find((s) => s.id === serviceId);
      // Move forward (or backward for past rows) to a day the doctor works
      let date = T.addDays(today.date, offset);
      if (offset !== 0) {
        for (let k = 0; k < 7 && !doctor.availability[T.weekday(date)]; k++) date = T.addDays(date, offset < 0 ? -1 : 1);
      }
      if (!doctor.availability[T.weekday(date)]) return; // doctor is off that day
      const slots = CF.slots.forDay(state, { doctorId, serviceId, date, ignoreNow: true });
      if (!slots.length) return;
      const time = slots[Math.min(slotIndex, slots.length - 1)];

      // Anything already in the past becomes completed so the demo stays believable
      const isPast = date < today.date || (date === today.date && T.toMin(time) < today.minutes);
      let status = statusHint === 'auto' ? 'confirmed' : statusHint;
      if (isPast && (status === 'confirmed' || status === 'pending')) status = 'completed';
      if (isPast && request) return;
      const createdAt = new Date(Date.now() - (6 - i * 0.3) * 86400000).toISOString();
      const appt = {
        id: `a-seed-${i}`,
        ref: CF.store.makeRef(state),
        serviceId, doctorId, date, time,
        duration: service.duration,
        patientName: name, phone,
        status,
        createdAt,
        consentAt: createdAt,
        request: null,
        history: [{ at: createdAt, action: 'Booked online' }]
      };
      if (request) {
        appt.request = { type: request, reason: request === 'cancel' ? 'Schedule conflict' : 'Travel', at: new Date().toISOString() };
        if (request === 'reschedule') {
          const alt = CF.slots.forDay(state, { doctorId, serviceId, date: T.addDays(date, 1), ignoreNow: true });
          if (alt.length) { appt.request.preferredDate = T.addDays(date, 1); appt.request.preferredTime = alt[Math.min(3, alt.length - 1)]; }
        }
      }
      state.appointments.push(appt);
      if (status === 'confirmed' || status === 'pending') CF.store.queueFor(state, appt, status === 'confirmed' ? 'confirmed' : 'received');
    });
    return state;
  }

  CF.data = { createSeed };
})();
