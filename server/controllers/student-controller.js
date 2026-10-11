import Student from '../models/student.js';
import {
  parseStudentQuery, currentTerm, termDto, studentScope, directoryPipeline,
  studentMatch, workflowMatch, studentDto, filterOptions, studentsWithPendingRequests,
} from '../utils/student-directory.js';

export const listStudents = async (req, res) => {
  let query;
  try {
    query = parseStudentQuery(req.query);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
  if (query.advisor === 'me') {
    if (req.user.role !== 'advisor') {
      return res.status(400).json({ message: 'Advisor me is only available to advisors' });
    }
    query = { ...query, advisor: String(req.user._id) };
  }
  try {
    const term = await currentTerm();
    const scope = studentScope(req.user.role);
    const match = studentMatch(query);
    if (query.pendingRequestType === 'none') {
      const pendingIds = await studentsWithPendingRequests();
      if (pendingIds.length > 0) match.$and = [...(match.$and ?? []), { _id: { $nin: pendingIds } }];
    }
    const [results, options] = await Promise.all([
      Student.aggregate([
        ...directoryPipeline({ $and: [scope, match] }, term),
        { $match: workflowMatch(query) },
        { $facet: {
          count: [{ $count: 'total' }],
          students: [
            { $set: { sortName: { $toLower: '$fullName' } } },
            { $sort: { sortName: 1, studentId: 1, _id: 1 } },
            { $skip: (query.page - 1) * 25 },
            { $limit: 25 },
          ],
        } },
      ]),
      filterOptions(scope, term, req.user),
    ]);
    res.status(200).json({
      students: results[0].students.map(studentDto),
      total: results[0].count[0]?.total ?? 0,
      page: query.page,
      pageSize: 25,
      filterOptions: options,
      term: termDto(term),
    });
  } catch {
    res.status(500).json({ message: 'Could not load students' });
  }
};

export const getStudent = async (req, res) => {
  if (!/^\d+-\d+$/.test(req.params.studentId) || req.params.studentId.length > 200 ||
      Object.keys(req.query).length) {
    return res.status(400).json({ message: 'Use a public student ID without query parameters' });
  }
  try {
    const term = await currentTerm();
    const [student] = await Student.aggregate(directoryPipeline({
      ...studentScope(req.user.role), studentId: req.params.studentId,
    }, term));
    if (!student) return res.status(404).json({ message: 'Student not found' });
    res.status(200).json({ student: studentDto(student), term: termDto(term) });
  } catch {
    res.status(500).json({ message: 'Could not load student' });
  }
};
