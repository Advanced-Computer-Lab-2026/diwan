import { describe, expect, it } from 'vitest';
import { findOfferingClashes, offeringScheduleBoxes, sortGroups } from './offering-schedule.js';

const session = (day, startTime, endTime, room = 'C7.01') => ({ day, startTime, endTime, room });
const lecture = { _id: 'l1', type: 'Lecture', groupNumber: 1, sessions: [session('Saturday', '08:15', '09:45', 'H1')] };
const lecture2 = { _id: 'l2', type: 'Lecture', groupNumber: 2, sessions: [session('Saturday', '08:15', '09:45', 'H2')] };
const tutorial = { _id: 't1', type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: [session('Sunday', '10:00', '11:30')] };
const clashingTutorial = { _id: 't2', type: 'Tutorial', groupNumber: 2, lectureGroup: 1, sessions: [session('Saturday', '09:00', '10:00')] };

describe('offering schedule', () => {
  it('sorts lectures, then tutorials, then labs by group number', () => {
    expect(sortGroups([clashingTutorial, lecture2, tutorial, lecture]).map((slot) => slot._id)).toEqual(['l1', 'l2', 't1', 't2']);
  });

  it('flags only a tutorial or lab that overlaps its paired lecture', () => {
    expect(findOfferingClashes([lecture, lecture2, tutorial])).toEqual([]);
    const clashes = findOfferingClashes([lecture, clashingTutorial]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0]).toMatchObject({ slotId: 't2', lectureId: 'l1', day: 'Saturday' });
  });

  it('builds grid boxes with pairing, custom times and clash state', () => {
    const clashes = findOfferingClashes([lecture, clashingTutorial]);
    const boxes = offeringScheduleBoxes([lecture, clashingTutorial], 'CSEN 301', clashes);
    expect(boxes.map((box) => box.group)).toEqual(['Lecture 1', 'Tutorial 2 (L1)']);
    expect(boxes[0]).toMatchObject({ time: null, state: 'clash', room: 'Room H1' });
    expect(boxes[1]).toMatchObject({ time: '09:00–10:00', state: 'clash' });
  });
});
