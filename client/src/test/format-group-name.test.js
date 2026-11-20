import { describe, expect, it } from 'vitest';
import { formatGroupName } from '../utils/format.js';

// GUC groups: the lecture group and one of its tutorials
describe('formatGroupName', () => {
  it('shows the lecture group and the tutorial', () => {
    expect(formatGroupName({ lectureGroup: 1, tutorialGroup: 8 })).toBe('Group 1 · Tutorial 8');
    expect(formatGroupName({ lectureGroup: 2, tutorialGroup: 22 })).toBe('Group 2 · Tutorial 22');
  });

  it('shows only the tutorial when the lecture group is unknown', () => {
    expect(formatGroupName({ lectureGroup: null, tutorialGroup: 8 })).toBe('Tutorial 8');
  });
});
