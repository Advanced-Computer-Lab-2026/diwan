// The server has no endpoints for these pages yet. Each function fails with a clear message
// until its endpoint exists; then its body becomes an apiRequest call (see course-offering-service.js).

function notConnected() {
  return Promise.reject(Object.assign(new Error('This page is not connected to the server yet.'), { status: 501 }));
}

// Advising student directory (advisors and coordinators)
export const getAdvisingStudents = () => notConnected();

// Completed, current and remaining courses of one advising student
export const getAcademicHistory = () => notConnected();

// One academic year of a student's transcript
export const getTranscript = () => notConnected();
