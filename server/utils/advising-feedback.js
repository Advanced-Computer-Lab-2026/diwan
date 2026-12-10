// Advising feedback (Sprint 3): plain values only, so the rules are easy to test.

// An advisor sees their own feedback only once this many students rated them, so a comment
// cannot be traced back to one of a handful of students
export const ADVISOR_VIEW_MIN_RATINGS = 3;

// Why the student cannot rate (or change a rating) for this schedule, or null
export const ratingBlocker = ({ schedule, advisorId, existing = null }) => {
  if (!schedule) return 'You have no schedule this term, so there is no advising to rate yet.';
  if (schedule.status !== 'Processed') {
    return existing
      ? 'Your schedule was reopened. You can change your rating once it is processed again.'
      : 'You can rate the advising once your schedule is processed.';
  }
  if (!existing && !advisorId) return 'You have no assigned advisor, so there is no advising to rate.';
  return null;
};

// Average to one decimal, how many ratings, and the latest; never stored
export const summarizeRatings = (feedback) => {
  if (feedback.length === 0) return { average: null, count: 0, latestAt: null };
  const total = feedback.reduce((sum, item) => sum + item.rating, 0);
  const latest = feedback.reduce((last, item) => (new Date(item.updatedAt) > new Date(last) ? item.updatedAt : last), feedback[0].updatedAt);
  return { average: Math.round((total / feedback.length) * 10) / 10, count: feedback.length, latestAt: new Date(latest) };
};

export const canAdvisorSeeFeedback = (count) => count >= ADVISOR_VIEW_MIN_RATINGS;
