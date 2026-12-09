// Sprint 3 major switching: one request in every status. Pending requests start from the student's
// current major; approved ones end at it (the seeded transfer students).
export const majorChangeRequests = [
  {
    studentId: '67-10112', fromMajor: 'CS', toMajor: 'DMET', status: 'Pending', daysAgo: 2,
    reason: 'I enjoyed the media and graphics topics in my first year much more than the theory courses.',
  },
  {
    studentId: '67-12045', fromMajor: null, toMajor: 'DMET', status: 'Pending', daysAgo: 3,
    reason: 'I am ready to declare a major and want to specialise in digital media.',
  },
  // Has a schedule this term, so the Coordinator sees why approval must wait until the term ends
  {
    studentId: '64-10458', fromMajor: 'CS', toMajor: 'DMET', status: 'Pending', daysAgo: 1,
    reason: 'I would like to move to DMET to work on computer vision projects.',
  },
  {
    studentId: '64-14421', fromMajor: 'DMET', toMajor: 'CS', status: 'Approved', daysAgo: 120,
    reason: 'I want to focus on software engineering and algorithms.', responseNote: 'Approved. Your advisor will plan your remaining CS courses.',
  },
  {
    studentId: '64-11524', fromMajor: 'DMET', toMajor: 'CS', status: 'Rejected', daysAgo: 20,
    reason: 'My friends are in CS and I would like to study with them.', responseNote: 'Please choose a major for your own academic goals.',
  },
  {
    studentId: '67-10845', fromMajor: 'CS', toMajor: 'DMET', status: 'Withdrawn', daysAgo: 15,
    reason: 'I was thinking about moving to DMET for the design courses.',
  },
];
