// A small CSV reader: commas, quotes, quotes inside quotes (""), and Windows line breaks.
// Line numbers match a spreadsheet, so a quoted value that spans lines keeps the row's first line.

function finish(rows, cells, field, recordLine) {
  cells.push(field);
  if (cells.some((cell) => cell.trim() !== '')) rows.push({ line: recordLine, cells });
}

export function parseCsv(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  if (source.trim() === '') {
    return { error: { line: 1, column: '', message: 'The file is empty.' } };
  }

  const rows = [];
  let cells = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else {
        if (char === '\n') line += 1;
        else if (char === '\r' && source[index + 1] === '\n') {
          field += '\n';
          index += 1;
          line += 1;
          continue;
        }
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      cells.push(field);
      field = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      finish(rows, cells, field, recordLine);
      cells = [];
      field = '';
      line += 1;
      recordLine = line;
      continue;
    }
    field += char;
  }

  if (quoted) {
    return { error: { line: recordLine, column: '', message: 'A quoted value was never closed.' } };
  }
  finish(rows, cells, field, recordLine);

  if (rows.length === 0) {
    return { error: { line: 1, column: '', message: 'The file is empty.' } };
  }

  const [headerRow, ...dataRows] = rows;
  return { header: headerRow.cells.map((cell) => cell.trim()), rows: dataRows };
}
