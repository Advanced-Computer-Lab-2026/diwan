import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ApiSession } from '../components/api-session.jsx';
import { importCourses } from '../services/course-service.js';
import '../styles/catalogue.css';

const TEMPLATE = [
  'code,name,creditHours,type,studyPlan,offeringSeasons,prerequisites,lectureHours,tutorialHours,labHours',
  'CSEN 301,Data Structures and Algorithms,6,core,CS:3;DMET:3,Winter,CSEN 102;CSEN 202,2,2,2',
  'CSEN 981,Robotics,4,elective,CS:9,Winter;Summer,CSEN 301,2,2,0',
].join('\n');

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'course-import-template.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function ImportForm() {
  const navigate = useNavigate();
  const [fileName, setFileName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [status, setStatus] = useState('idle');
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState([]);
  const [formError, setFormError] = useState('');

  async function handleFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileName(file.name);
    setFormError('');
    setStatus('checking');
    try {
      const text = await file.text();
      setCsvText(text);
      const { data } = await importCourses(text, { dryRun: true });
      setPreview(data);
      setErrors([]);
      setStatus('ready');
    } catch (error) {
      setPreview(null);
      setErrors(error.details ?? []);
      setFormError(error.details ? '' : error.message);
      setStatus('invalid');
    }
  }

  async function handleImport() {
    setStatus('importing');
    setFormError('');
    try {
      const { data } = await importCourses(csvText);
      const created = `${data.created} course(s) created`;
      const updated = `${data.updated} updated`;
      navigate('/catalogue', { state: { message: `${created}, ${updated}.` } });
    } catch (error) {
      setPreview(null);
      setErrors(error.details ?? []);
      setFormError(error.details ? '' : error.message);
      setStatus('invalid');
    }
  }

  return (
    <div className="page-stack">
      <PageHeading
        backTo="/catalogue"
        backLabel="Course catalogue"
        eyebrow="Course catalogue"
        title="Import courses"
        description="New codes are added and existing codes are updated. If any row is invalid, nothing is imported."
      />
      <section className="panel">
        <div className="import-actions">
          <label className="button button-secondary import-file">
            <FileSpreadsheet size={18} aria-hidden="true" />
            Choose CSV
            <input className="sr-only" type="file" accept=".csv,text/csv" onChange={handleFile} />
          </label>
          <button className="button button-quiet" type="button" onClick={downloadTemplate}>
            <FileDown size={18} aria-hidden="true" />
            Download template
          </button>
          {fileName && <span className="muted">{fileName}</span>}
        </div>
        {status === 'checking' && <p className="muted" role="status">Checking the file...</p>}
        {formError && <p className="form-error" role="alert">{formError}</p>}
      </section>

      {status === 'invalid' && errors.length > 0 && (
        <section className="panel" aria-labelledby="import-errors-heading">
          <h2 id="import-errors-heading">Fix these rows</h2>
          <p className="muted">Nothing was imported.</p>
          <div className="table-scroll import-table">
            <table>
              <thead><tr><th>Line</th><th>Column</th><th>Problem</th></tr></thead>
              <tbody>
                {errors.map((error, index) => (
                  <tr key={`${error.line}-${error.column}-${index}`}>
                    <td>{error.line}</td>
                    <td>{error.column || '—'}</td>
                    <td>{error.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {preview && (status === 'ready' || status === 'importing') && (
        <section className="panel" aria-labelledby="import-preview-heading">
          <h2 id="import-preview-heading">Ready to import</h2>
          <div className="import-summary">
            <p><strong>{preview.created}</strong><span className="muted"> to create</span></p>
            <p><strong>{preview.updated}</strong><span className="muted"> to update</span></p>
          </div>
          <div className="table-scroll import-table">
            <table>
              <thead><tr><th>Line</th><th>Code</th><th>Name</th><th>Action</th></tr></thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={`${row.line}-${row.code}`}>
                    <td>{row.line}</td>
                    <td><span className="course-code">{row.code}</span></td>
                    <td>{row.name}</td>
                    <td><Badge tone={row.action === 'create' ? 'success' : 'info'}>{row.action === 'create' ? 'Create' : 'Update'}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="course-form-actions">
            <Link className="button button-secondary" to="/catalogue">Cancel</Link>
            <button className="button button-primary" type="button" onClick={handleImport} disabled={status !== 'ready'}>
              {status === 'importing' ? 'Importing...' : 'Import'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export default function CourseImportPage() {
  return (
    <ApiSession>
      {(user) => (user.role === 'admin' ? <ImportForm /> : <p className="form-error">Only an administrator can import courses.</p>)}
    </ApiSession>
  );
}
