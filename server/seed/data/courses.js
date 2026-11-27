// Seed courses: MET and DMET curriculum sheet + English + German + 10 electives

// Who takes the course, and in which semester
const both = (semester) => [{ major: 'CS', semester }, { major: 'DMET', semester }];
const cs = (semester) => [{ major: 'CS', semester }];
const dmet = (semester) => [{ major: 'DMET', semester }];

// Odd semesters run in Winter, even semesters in Spring
const seasonOf = (semester) => (semester % 2 === 1 ? ['Winter'] : ['Spring']);

// Builds one course. creditHours = lecture + tutorial + lab, as in the sheet's "Total Hours"
const course = (code, name, [lectureHours, tutorialHours, labHours], studyPlan, prerequisites = [], type = 'core') => ({
  code,
  name,
  lectureHours,
  tutorialHours,
  labHours,
  creditHours: lectureHours + tutorialHours + labHours,
  type,
  studyPlan,
  offeringSeasons: seasonOf(studyPlan[0].semester),
  prerequisites, // course codes; seed.js turns them into ids
});

export const courses = [
  // 1st semester
  course('CSEN 102', 'Introduction to Computer Science', [2, 2, 2], both(1)),
  course('MATH 103', 'Maths', [4, 4, 0], both(1)),
  course('CHEMp 102', 'Chemistry', [0, 0, 2], both(1)),
  { ...course('CHEMt 102', 'Chemistry', [2, 2, 0], both(1)), offeringSeasons: ['Winter', 'Summer'] },
  course('PHYS 101', 'Physics', [3, 2, 0], both(1)),
  course('EDPT 201', 'Production Technology', [1, 2, 0], both(1)),

  // 2nd semester
  course('MATH 203', 'Mathematics I', [4, 4, 0], both(2), ['MATH 103']),
  course('PHYS 202', 'Physics II', [3, 2, 0], both(2), ['PHYS 101']),
  course('CSEN 202', 'Introduction to Computer Programming', [2, 2, 2], both(2), ['CSEN 102']),
  course('ENGD 301', 'Engineering Drawing & Design', [1, 2, 0], both(2)),
  course('ELCT 201', 'Digital Logic Design', [2, 2, 0], both(2)),

  // 3rd semester
  course('MATH 301', 'Mathematics III', [4, 4, 0], both(3), ['MATH 103', 'MATH 203']),
  course('PHYSp 301', 'Physics III (p)', [0, 0, 2], both(3)),
  course('PHYSt 301', 'Physics III (t)', [3, 2, 0], both(3), ['PHYS 101', 'PHYS 202']),
  course('ELCT 301', 'Electric Circuits I', [2, 2, 2], both(3)),
  course('CSEN 301', 'Data Structures and Algorithms', [2, 2, 2], both(3), ['CSEN 102', 'CSEN 202']),

  // 4th semester
  course('MATH 401', 'Mathematics IV Probability and Statistics', [2, 2, 0], both(4), ['MATH 103', 'MATH 203', 'MATH 301']),
  course('CSEN 403', 'Concepts of Programming Languages', [2, 2, 0], both(4), ['CSEN 202']),
  course('CSIS 402', 'Computer Organization and System Programming', [2, 2, 0], both(4), ['ELCT 201']),
  course('CSEN 401', 'Computer Programming Lab', [2, 0, 2], both(4), ['CSEN 202', 'CSEN 301']),
  course('ELCT 401', 'Electric Circuits II', [2, 2, 2], both(4), ['ELCT 301']),
  course('COMM 401', 'Signal and System Theory', [2, 2, 2], both(4), ['MATH 103']),

  // 5th semester
  course('MATH 501', 'Mathematics V (Discrete Math)', [2, 2, 0], both(5)),
  course('DMET 501', 'Introduction to Media Engineering', [2, 2, 0], both(5), ['CSEN 202']),
  course('CSEN 501', 'Data Base I', [2, 2, 2], both(5)),
  course('CSEN 503', 'Introduction to Communication Networks', [2, 2, 0], both(5), ['CSEN 301']),
  course('CSEN 605', 'Digital System Design', [2, 2, 0], both(5)),
  course('CSEN 502', 'Theory of Computation', [4, 2, 0], cs(5), ['CSEN 202']),
  // Semester 5 for DMET, semester 7 for CS (the sheet's "0" total is a typo: 2 + 2 + 2 = 6)
  course('DMET 502', 'Computer Graphics', [2, 2, 2], [{ major: 'DMET', semester: 5 }, { major: 'CS', semester: 7 }], ['CSEN 202', 'CSEN 301']),

  // 6th semester
  course('CSEN 601', 'Computer System Architecture', [2, 2, 2], both(6), ['ELCT 201', 'CSIS 402']),
  course('CSEN 602', 'Operating Systems', [2, 2, 0], both(6), ['CSEN 301']),
  course('MNGT 601', 'Introduction to Management', [2, 0, 0], both(6), [], 'huma'),
  course('DMET 602', 'Network and Media lab', [2, 0, 2], both(6), ['CSEN 503']),
  course('CSEN 603', 'Software Engineering', [2, 0, 2], cs(6)),
  course('CSEN 604', 'Data Bases II', [2, 0, 2], cs(6), ['CSEN 501']),
  course('DMET 601', 'Web Technologies and Usability', [2, 0, 2], dmet(6), ['CSEN 202']),
  course('DMET 603', 'Digital Signal Processing', [2, 2, 0], dmet(6), ['COMM 401']),

  // 7th semester (DMET 502 for CS is above)
  course('CSEN 701', 'Embedded System Architecture', [3, 2, 0], both(7)),
  course('CSEN 703', 'Analysis and Design of Algorithms', [2, 2, 0], cs(7)),
  course('CSEN 702', 'Microprocessors', [3, 2, 0], cs(7), ['CSEN 601']),
  course('CSEN 704', 'Advanced Computer Lab', [0, 0, 4], cs(7)),
  course('DMET 702', 'Visualization and Animation', [3, 2, 2], dmet(7), ['CSEN 202', 'CSEN 301', 'DMET 502']),
  course('DMET 703', 'Video and Audio Technology', [2, 2, 0], dmet(7), ['DMET 603']),
  course('DMET 704', 'Multimedia & Networking', [2, 2, 0], dmet(7), ['CSEN 503']),
  course('DMET 706', 'Advanced Media Lab', [0, 0, 4], dmet(7)),

  // 8th semester: bachelor project, no courses in the sheet

  // 9th semester
  course('DMET 901', 'Computer Vision', [2, 2, 0], both(9), ['DMET 502']),
  course('CSEN 901', 'Artificial Intelligence', [2, 2, 0], cs(9), ['CSEN 301']),
  course('CSEN 903', 'Advanced Computer Lab', [0, 0, 4], cs(9)),
  course('DMET 902', 'Advanced Video Processing', [2, 2, 0], dmet(9), ['DMET 603', 'DMET 703']),
  course('DMET 904', 'Advanced Media Lab', [0, 0, 4], dmet(9)),

  // 10th semester
  course('HUMA 1001', 'Project Management', [2, 2, 0], both(10), [], 'huma'),
  course('CSEN 1001', 'Computer and Network Security', [2, 2, 0], cs(10)),
  course('CSEN 1002', 'Advanced Computer Lab', [0, 0, 4], cs(10)),
  course('CSEN 1003', 'Compiler', [2, 2, 0], cs(10), ['CSEN 502']),
  course('DMET 1001', 'Image Processing', [2, 2, 0], dmet(10), ['DMET 603']),
  course('DMET 1002', 'Advanced Media Lab', [0, 0, 4], dmet(10)),
  course('DMET 1003', 'Audio and Acoustics', [2, 2, 0], dmet(10), ['DMET 603', 'COMM 401']),

  // English (huma). The sheet gives only total hours, so they're stored as lecture hours
  course('AS 102', 'English for Academic Purposes', [2, 0, 0], both(1), [], 'huma'),
  course('SM 101', 'Scientific Methods', [2, 0, 0], both(2), [], 'huma'),
  course('CPS 402', 'Communication and Presentation Skills', [2, 0, 0], both(3), [], 'huma'),
  course('RPW 401', 'Research Paper Writing', [2, 0, 0], both(4), [], 'huma'),

  // German (huma, req 60)
  course('DE 101', 'German 1', [4, 0, 0], both(1), [], 'huma'),
  course('DE 202', 'German 2', [4, 0, 0], both(2), [], 'huma'),
  course('DE 303', 'German 3', [4, 0, 0], both(3), [], 'huma'),
  course('DE 404', 'German 4', [4, 0, 0], both(4), [], 'huma'),

  // Evaluation DB: 10 electives. Semester 9 = Winter, semester 10 = Spring
  course('CSEN 905', 'Mobile and Pervasive Computing', [2, 2, 0], both(9), [], 'elective'),
  course('CSEN 906', 'Constraint Programming', [2, 2, 0], both(9), ['CSEN 403'], 'elective'),
  course('CSEN 909', 'Cloud Computing', [2, 2, 0], both(9), [], 'elective'),
  course('CSEN 910', 'Sensor Networks', [2, 2, 0], both(9), [], 'elective'),
  course('CSEN 911', 'Data Mining', [2, 2, 0], both(9), ['CSEN 501'], 'elective'),
  // Semester 10: its prerequisite CSEN 901 is itself a semester 9 course
  course('CSEN 907', 'Knowledge Representation and Reasoning', [2, 2, 0], both(10), ['CSEN 901'], 'elective'),
  course('CSEN 1004', 'Fuzzy Logic Control & Hybrid Systems', [2, 2, 0], both(10), [], 'elective'),
  course('CSEN 1005', 'Neural Networks', [2, 2, 0], both(10), [], 'elective'),
  course('CSEN 1006', 'Distributed Systems', [2, 2, 0], both(10), ['CSEN 602'], 'elective'),
  course('CSEN 1016', 'Pattern Recognition & Data Mining', [2, 2, 0], both(10), [], 'elective'),
];