// Sprint 3: lecturer and TA contact details. Groups are "<course code> <type> <group number>" in the
// term of this student's seeded schedule (the Winter term that seed/data/schedules.js fills).
export const termOfStudent = '64-10234';
// Omar Hassan (64-10234) and Ziad Hesham (64-10458) see a TA for most tutorials and labs; CSEN 503
// Tutorial 2 keeps no TA of its own, so it shows the course instructor instead.
export const offices = [
  { email: 'amr.fathy@guc.edu.eg', office: 'C7.214' },
  { email: 'nadia.samir@guc.edu.eg', office: 'C3.105' },
  { email: 'hesham.kamel@guc.edu.eg', office: 'C7.218' },
  { email: 'rana.adly@guc.edu.eg', office: 'D4.012' },
];

// Karim Saleh has no office yet, so his shows as Not available
export const teachingAssistants = [
  { fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: 'C7.110' },
  { fullName: 'Youssef Nabil', email: 'youssef.nabil@guc.edu.eg', office: 'C7.112' },
  { fullName: 'Hana Mostafa', email: 'hana.mostafa@guc.edu.eg', office: 'C7.305' },
  { fullName: 'Karim Saleh', email: 'karim.saleh@guc.edu.eg', office: '' },
];

export const groupStaff = [
  { group: 'MATH 501 Lecture 1', instructors: ['nadia.samir@guc.edu.eg'] },
  { group: 'MATH 501 Tutorial 1', instructors: ['mona.adel@guc.edu.eg'] },
  { group: 'MATH 501 Tutorial 2', instructors: ['mona.adel@guc.edu.eg'] },
  { group: 'CSEN 501 Lecture 1', instructors: ['amr.fathy@guc.edu.eg'] },
  { group: 'CSEN 501 Tutorial 1', instructors: ['youssef.nabil@guc.edu.eg'] },
  { group: 'CSEN 501 Tutorial 2', instructors: ['youssef.nabil@guc.edu.eg'] },
  { group: 'CSEN 501 Lab 1', instructors: ['hana.mostafa@guc.edu.eg'] },
  { group: 'CSEN 501 Lab 2', instructors: ['hana.mostafa@guc.edu.eg'] },
  { group: 'CSEN 503 Tutorial 1', instructors: ['karim.saleh@guc.edu.eg'] },
  // CSEN 502 has two instructors; its first lecture group is Amr Fathy's alone
  { group: 'CSEN 502 Lecture 1', instructors: ['amr.fathy@guc.edu.eg'] },
];
