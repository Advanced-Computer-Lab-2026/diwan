import Student from '../models/student.js';
import {
  parseStudentQuery, currentTerm, termDto, studentScope, loadDirectoryRows, studentMatch,
  matchesWorkflowFilters, compareDirectoryRows, studentDto, buildFilterOptions,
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
    // Req 6, 52: workflow status and pending requests are derived, so they are filtered after loading
    const [rows, matchedIds] = await Promise.all([
      loadDirectoryRows(scope, term),
      Student.find({ $and: [scope, studentMatch(query)] }).distinct('_id'),
    ]);
    const matched = new Set(matchedIds.map(String));
    const results = rows
      .filter((row) => matched.has(String(row._id)) && matchesWorkflowFilters(row, query))
      .sort(compareDirectoryRows);
    res.status(200).json({
      students: results.slice((query.page - 1) * 25, query.page * 25).map(studentDto),
      total: results.length,
      page: query.page,
      pageSize: 25,
      filterOptions: buildFilterOptions(rows, req.user),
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
    const [student] = await loadDirectoryRows({
      ...studentScope(req.user.role), studentId: req.params.studentId,
    }, term);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    res.status(200).json({ student: studentDto(student), term: termDto(term) });
  } catch {
    res.status(500).json({ message: 'Could not load student' });
  }
};
