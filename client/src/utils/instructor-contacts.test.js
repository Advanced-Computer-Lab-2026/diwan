import { describe, expect, it } from 'vitest';
import { contactsFromSchedule } from './instructor-contacts.js';

const amr = { id: 'a', fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214' };
const mona = { id: 'm', fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: null };

describe('contactsFromSchedule', () => {
  it('lists each person once with every group they teach, lecturers first', () => {
    const contacts = contactsFromSchedule([
      { code: 'MATH 501', name: 'Math', groups: [{ type: 'Tutorial', groupNumber: 2, staff: [{ ...mona, role: 'TA' }] }] },
      { code: 'CSEN 501', name: 'Databases', groups: [
        { type: 'Lecture', groupNumber: 1, staff: [{ ...amr, role: 'Lecturer' }] },
        { type: 'Lab', groupNumber: 1, staff: [{ ...amr, role: 'Course instructor' }] },
        { type: 'Tutorial', groupNumber: 1, staff: [{ ...mona, role: 'TA' }] },
      ] },
    ]);
    expect(contacts.map((contact) => contact.fullName)).toEqual(['Amr Fathy', 'Mona Adel']);
    expect(contacts[0].roles).toEqual(['Lecturer', 'Course instructor']);
    expect(contacts[0].teaches).toEqual([
      { code: 'CSEN 501', name: 'Databases', type: 'Lecture', groupNumber: 1 },
      { code: 'CSEN 501', name: 'Databases', type: 'Lab', groupNumber: 1 },
    ]);
    expect(contacts[1]).toMatchObject({ email: 'mona.adel@guc.edu.eg', office: null, roles: ['TA'] });
    expect(contacts[1]).not.toHaveProperty('role');
  });

  it('is empty when no group has staff details', () => {
    expect(contactsFromSchedule([{ code: 'X', name: 'X', groups: [{ type: 'Lecture', groupNumber: 1, instructors: ['Old'] }] }])).toEqual([]);
    expect(contactsFromSchedule()).toEqual([]);
  });
});
