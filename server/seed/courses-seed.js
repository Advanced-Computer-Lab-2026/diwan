import Course from '../models/course-model.js';
import { COURSE_TYPES, MAJORS } from '../config/constants.js';
import { resolvePrerequisites, findPrerequisiteCycle } from '../utils/course-catalogue.js';

// The MET and DMET curriculum sheet (docs/MET_and_DMET_curriculum.md), with its errors fixed:
// DMET 502's total of 0 is 6 (2+2+2), the prerequisite "DMET603" is DMET 603, Seminar (no code
// in the sheet) is HUMA 1002, and the "Elective I/II" slots are left out because they are not
// courses. The real electives students pick from are at the bottom.

const { CORE, ELECTIVE, HUMA: HUMANITIES } = COURSE_TYPES;
const both = (semester) => MAJORS.map((major) => ({ major, semester }));
const csen = (semester) => [{ major: 'CSEN', semester }];
const dmet = (semester) => [{ major: 'DMET', semester }];

// hours is [lecture, tutorial, lab] (credit hours are their sum), or just the credit hours when
// the sheet gives no breakdown (English and German).
const CURRICULUM = [
  // Semester 1
  ['CSEN 102', 'Introduction to Computer Science', [2, 2, 2], both(1)],
  ['MATH 103', 'Mathematics', [4, 4, 0], both(1)],
  ['CHEMp 102', 'Chemistry (p)', [0, 0, 2], both(1)],
  ['CHEMt 102', 'Chemistry (t)', [2, 2, 0], both(1)],
  ['PHYS 101', 'Physics', [3, 2, 0], both(1)],
  ['EDPT 201', 'Production Technology', [1, 2, 0], both(1)],
  // Semester 2
  ['MATH 203', 'Mathematics I', [4, 4, 0], both(2), ['MATH 103']],
  ['PHYS 202', 'Physics II', [3, 2, 0], both(2), ['PHYS 101']],
  ['CSEN 202', 'Introduction to Computer Programming', [2, 2, 2], both(2), ['CSEN 102']],
  ['ENGD 301', 'Engineering Drawing & Design', [1, 2, 0], both(2)],
  ['ELCT 201', 'Digital Logic Design', [2, 2, 0], both(2)],
  // Semester 3
  ['MATH 301', 'Mathematics III', [4, 4, 0], both(3), ['MATH 103', 'MATH 203']],
  ['PHYSp 301', 'Physics III (p)', [0, 0, 2], both(3)],
  ['PHYSt 301', 'Physics III (t)', [3, 2, 0], both(3), ['PHYS 101', 'PHYS 202']],
  ['ELCT 301', 'Electric Circuits I', [2, 2, 2], both(3)],
  ['CSEN 301', 'Data Structures and Algorithms', [2, 2, 2], both(3), ['CSEN 102', 'CSEN 202']],
  // Semester 4
  ['MATH 401', 'Mathematics IV Probability and Statistics', [2, 2, 0], both(4), ['MATH 103', 'MATH 203', 'MATH 301']],
  ['CSEN 403', 'Concepts of Programming Languages', [2, 2, 0], both(4), ['CSEN 202']],
  ['CSIS 402', 'Computer Organization and System Programming', [2, 2, 0], both(4), ['ELCT 201']],
  ['CSEN 401', 'Computer Programming Lab', [2, 0, 2], both(4), ['CSEN 202', 'CSEN 301']],
  ['ELCT 401', 'Electric Circuits II', [2, 2, 2], both(4), ['ELCT 301']],
  ['COMM 401', 'Signal and System Theory', [2, 2, 2], both(4), ['MATH 103']],
  // Semester 5
  ['MATH 501', 'Mathematics V (Discrete Math)', [2, 2, 0], both(5)],
  ['DMET 501', 'Introduction to Media Engineering', [2, 2, 0], both(5), ['CSEN 202']],
  ['CSEN 501', 'Data Base I', [2, 2, 2], both(5)],
  ['CSEN 503', 'Introduction to Communication Networks', [2, 2, 0], both(5), ['CSEN 301']],
  ['CSEN 605', 'Digital System Design', [2, 2, 0], both(5)],
  ['CSEN 502', 'Theory of Computation', [4, 2, 0], csen(5), ['CSEN 202']],
  // DMET takes Computer Graphics in semester 5, CSEN in semester 7.
  ['DMET 502', 'Computer Graphics', [2, 2, 2], [...dmet(5), ...csen(7)], ['CSEN 202', 'CSEN 301']],
  // Semester 6
  ['CSEN 601', 'Computer System Architecture', [2, 2, 2], both(6), ['ELCT 201', 'CSIS 402']],
  ['CSEN 602', 'Operating Systems', [2, 2, 0], both(6), ['CSEN 301']],
  ['MNGT 601', 'Introduction to Management', [2, 0, 0], both(6), [], HUMANITIES],
  ['DMET 602', 'Network and Media Lab', [2, 0, 2], both(6), ['CSEN 503']],
  ['CSEN 603', 'Software Engineering', [2, 0, 2], csen(6)],
  ['CSEN 604', 'Data Bases II', [2, 0, 2], csen(6), ['CSEN 501']],
  ['DMET 601', 'Web Technologies and Usability', [2, 0, 2], dmet(6), ['CSEN 202']],
  ['DMET 603', 'Digital Signal Processing', [2, 2, 0], dmet(6), ['COMM 401']],
  // Semester 7
  ['CSEN 701', 'Embedded System Architecture', [3, 2, 0], both(7)],
  ['CSEN 703', 'Analysis and Design of Algorithms', [2, 2, 0], csen(7)],
  ['CSEN 702', 'Microprocessors', [3, 2, 0], csen(7), ['CSEN 601']],
  ['CSEN 704', 'Advanced Computer Lab', [0, 0, 4], csen(7)],
  ['DMET 702', 'Visualization and Animation', [3, 2, 2], dmet(7), ['CSEN 202', 'CSEN 301', 'DMET 502']],
  ['DMET 703', 'Video and Audio Technology', [2, 2, 0], dmet(7), ['DMET 603']],
  ['DMET 704', 'Multimedia & Networking', [2, 2, 0], dmet(7), ['CSEN 503']],
  ['DMET 706', 'Advanced Media Lab', [0, 0, 4], dmet(7)],
  // Semester 8 is the bachelor project, which is not a catalogue course.
  // Semester 9
  ['DMET 901', 'Computer Vision', [2, 2, 0], both(9), ['DMET 502']],
  ['CSEN 901', 'Artificial Intelligence', [2, 2, 0], csen(9), ['CSEN 301']],
  ['CSEN 903', 'Advanced Computer Lab', [0, 0, 4], csen(9)],
  ['DMET 902', 'Advanced Video Processing', [2, 2, 0], dmet(9), ['DMET 603', 'DMET 703']],
  ['DMET 904', 'Advanced Media Lab', [0, 0, 4], dmet(9)],
  // Semester 10
  ['HUMA 1001', 'Project Management', [2, 2, 0], both(10), [], HUMANITIES],
  ['HUMA 1002', 'Seminar', [2, 0, 0], both(10), [], HUMANITIES],
  ['CSEN 1001', 'Computer and Network Security', [2, 2, 0], csen(10)],
  ['CSEN 1002', 'Advanced Computer Lab', [0, 0, 4], csen(10)],
  ['CSEN 1003', 'Compiler', [2, 2, 0], csen(10), ['CSEN 502']],
  ['DMET 1001', 'Image Processing', [2, 2, 0], dmet(10), ['DMET 603']],
  ['DMET 1002', 'Advanced Media Lab', [0, 0, 4], dmet(10)],
  ['DMET 1003', 'Audio and Acoustics', [2, 2, 0], dmet(10), ['DMET 603', 'COMM 401']],
  // English: the semester is the first digit of the code.
  ['AS 102', 'English for Academic Purposes', 2, both(1)],
  ['SM 101', 'Scientific Methods', 2, both(1)],
  ['CPS 402', 'Communication and Presentation Skills', 2, both(4)],
  ['RPW 401', 'Research Paper Writing', 2, both(4)],
  // German (humanities): DE 303 is semester 3.
  ['DE 101', 'German 1', 4, both(1), [], HUMANITIES],
  ['DE 202', 'German 2', 4, both(2), ['DE 101'], HUMANITIES],
  ['DE 303', 'German 3', 4, both(3), ['DE 202'], HUMANITIES],
  ['DE 404', 'German 4', 4, both(4), ['DE 303'], HUMANITIES],
];

// The sheet only has "Elective I/II" slots (2/2/0, 4 hours) in semesters 9 and 10. These fill them,
// with a mix of seasons so offering and filtering by season can be demoed.
const ELECTIVES = [
  ['CSEN 951', 'Machine Learning', both(9), ['CSEN 301', 'MATH 401'], ['Winter']],
  ['CSEN 952', 'Cloud Computing', both(9), ['CSEN 503', 'CSEN 602'], ['Winter', 'Summer']],
  ['CSEN 953', 'Data Mining', csen(9), ['CSEN 501'], ['Winter']],
  ['CSEN 954', 'Natural Language Processing', csen(10), ['CSEN 901'], ['Spring']],
  ['CSEN 955', 'Distributed Systems', csen(10), ['CSEN 602'], ['Spring', 'Summer']],
  ['DMET 951', 'Computer Game Development', both(9), ['DMET 502'], ['Winter']],
  ['DMET 952', 'Human-Computer Interaction', dmet(9), ['DMET 601'], ['Winter', 'Summer']],
  ['DMET 953', 'Mobile Application Development', both(10), ['CSEN 202'], ['Spring', 'Summer']],
  ['DMET 954', 'Augmented and Virtual Reality', dmet(10), ['DMET 702'], ['Spring']],
  ['DMET 955', 'Information Retrieval', dmet(10), ['CSEN 501'], ['Spring']],
];

// Odd semesters run in Winter and even ones in Spring.
const seasonsFor = (studyPlan) => [
  ...new Set(studyPlan.map(({ semester }) => (semester % 2 === 1 ? 'Winter' : 'Spring'))),
];

function fromCurriculum([code, name, hours, studyPlan, prerequisites = [], type = CORE]) {
  const breakdown = Array.isArray(hours)
    ? { lectureHours: hours[0], tutorialHours: hours[1], labHours: hours[2], creditHours: hours[0] + hours[1] + hours[2] }
    : { creditHours: hours };
  return { code, name, ...breakdown, type, studyPlan, offeringSeasons: seasonsFor(studyPlan), prerequisites };
}

const fromElectives = ([code, name, studyPlan, prerequisites, offeringSeasons]) => ({
  code,
  name,
  lectureHours: 2,
  tutorialHours: 2,
  labHours: 0,
  creditHours: 4,
  type: ELECTIVE,
  studyPlan,
  offeringSeasons,
  prerequisites,
});

export const COURSES = [...CURRICULUM.map(fromCurriculum), ...ELECTIVES.map(fromElectives)];

export default async function seedCourses() {
  await Course.deleteMany({});

  // Pass 1: every course without prerequisites, so pass 2 can find any course by its code.
  // create() (not insertMany) so every course passes the model's checks.
  const created = await Course.create(COURSES.map(({ prerequisites, ...course }) => course));

  // Pass 2: link prerequisites by code, failing loudly on a typo instead of silently dropping it.
  const changes = [];
  for (const [index, course] of created.entries()) {
    const codes = COURSES[index].prerequisites;
    if (codes.length === 0) continue;
    const { ids, unknown } = await resolvePrerequisites(codes);
    if (unknown.length > 0) throw new Error(`${course.code} has unknown prerequisites: ${unknown.join(', ')}`);
    course.prerequisites = ids;
    changes.push({ id: course._id, code: course.code, prerequisites: ids });
  }

  const cycle = await findPrerequisiteCycle(changes);
  if (cycle) throw new Error(`Prerequisite loop in the seed: ${cycle.join(' -> ')}`);
  await Promise.all(changes.map(({ id }) => created.find((course) => course._id.equals(id)).save()));

  console.log(`Seeded ${created.length} courses (${ELECTIVES.length} electives)`);
}
