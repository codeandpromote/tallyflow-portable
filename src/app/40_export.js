  // --- Pure-JS Offline .XLSX (OOXML ZIP Store) & .PDF 1.4 Generators ---
  function xmlEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colLetter(idx) {
    let s = '';
    let n = idx + 1;
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c ^= bytes[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipStore(files) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach(f => {
      const nameBytes = enc.encode(f.name);
      const dataBytes = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lhv = new DataView(lh.buffer);
      lhv.setUint32(0, 0x04034b50, true);
      lhv.setUint16(4, 20, true);
      lhv.setUint16(6, 0x0800, true);
      lhv.setUint16(8, 0, true); // Store
      lhv.setUint16(10, 0, true);
      lhv.setUint16(12, 0, true);
      lhv.setUint32(14, crc, true);
      lhv.setUint32(18, dataBytes.length, true);
      lhv.setUint32(22, dataBytes.length, true);
      lhv.setUint16(26, nameBytes.length, true);
      lhv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const chv = new DataView(ch.buffer);
      chv.setUint32(0, 0x02014b50, true);
      chv.setUint16(4, 20, true);
      chv.setUint16(6, 20, true);
      chv.setUint16(8, 0x0800, true);
      chv.setUint16(10, 0, true);
      chv.setUint16(12, 0, true);
      chv.setUint16(14, 0, true);
      chv.setUint32(16, crc, true);
      chv.setUint32(20, dataBytes.length, true);
      chv.setUint32(24, dataBytes.length, true);
      chv.setUint16(28, nameBytes.length, true);
      chv.setUint16(30, 0, true);
      chv.setUint16(32, 0, true);
      chv.setUint16(34, 0, true);
      chv.setUint16(36, 0, true);
      chv.setUint32(38, 0, true);
      chv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    });

    const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function exportXLSX(filename, sheetTitle, headers, rows) {
    const allRows = [
      [sheetTitle],
      headers,
      ...rows
    ];

    const sheetRowsXml = allRows.map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row.map((val, cIdx) => {
        const ref = colLetter(cIdx) + rNum;
        const style = rIdx <= 1 ? ' s="1"' : '';
        if (typeof val === 'number' && !isNaN(val) && rIdx >= 2) {
          return `<c r="${ref}"${style}><v>${val}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"${style}><is><t>${xmlEsc(val)}</t></is></c>`;
      }).join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    }).join('');

    const colsXml = headers.map((h, i) => {
      const maxLen = Math.max(12, String(h).length + 4, ...rows.map(r => String(r[i] == null ? '' : r[i]).length + 2));
      return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(42, maxLen)}" customWidth="1"/>`;
    }).join('');

    const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<cols>' + colsXml + '</cols>' +
      '<sheetData>' + sheetRowsXml + '</sheetData>' +
      '</worksheet>';

    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2">' +
      '<font><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF0F4C5C"/><name val="Calibri"/></font>' +
      '</fonts>' +
      '<fills count="3">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F2F5"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
      '</cellXfs>' +
      '</styleSheet>';

    const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    const wbRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    const rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    const blob = buildZipStore([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRelsXml },
      { name: 'xl/styles.xml', data: stylesXml },
      { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
    ]);

    triggerDownload(blob, filename);
    showToast('Downloaded Excel: ' + filename);
  }

  function pdfStr(s) {
    return String(s == null ? '' : s)
      .replace(/₹/g, 'Rs. ')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function exportPDF(filename, title, subtitle, headers, rows) {
    const pageW = 842, pageH = 595; // A4 Landscape
    const marginX = 34;
    const usableW = pageW - marginX * 2;
    const colCount = headers.length;
    const colW = usableW / colCount;
    const maxChars = Math.max(8, Math.floor(colW / 5.2));

    function trunc(txt) {
      const s = pdfStr(txt);
      return s.length > maxChars ? s.slice(0, maxChars - 2) + '..' : s;
    }

    const pagesContent = [];
    let cmds = [];
    let y = pageH - 42;

    function startPage() {
      cmds = [];
      y = pageH - 40;
      cmds.push('0.06 0.30 0.36 rg 34 ' + (y - 6) + ' ' + usableW + ' 24 re f');
      cmds.push('1 1 1 rg BT /F2 12 Tf 42 ' + (y + 2) + ' Td (' + pdfStr(title) + ') Tj ET');
      y -= 22;
      cmds.push('0.25 0.30 0.38 rg BT /F1 9 Tf 36 ' + y + ' Td (' + pdfStr(subtitle) + ') Tj ET');
      y -= 18;
      // Header row
      cmds.push('0.94 0.96 0.98 rg 34 ' + (y - 4) + ' ' + usableW + ' 16 re f');
      cmds.push('0.06 0.30 0.36 rg');
      headers.forEach((h, i) => {
        const x = marginX + 4 + i * colW;
        cmds.push('BT /F2 8.5 Tf ' + x.toFixed(1) + ' ' + y + ' Td (' + trunc(h) + ') Tj ET');
      });
      y -= 18;
      cmds.push('0 0 0 rg');
    }

    startPage();
    rows.forEach((r, rIdx) => {
      if (y < 42) {
        pagesContent.push(cmds.join('\n'));
        startPage();
      }
      if (rIdx % 2 === 1) {
        cmds.push('0.98 0.98 0.99 rg 34 ' + (y - 3) + ' ' + usableW + ' 14 re f 0 0 0 rg');
      }
      r.forEach((cell, i) => {
        const x = marginX + 4 + i * colW;
        cmds.push('BT /F1 8 Tf ' + x.toFixed(1) + ' ' + y + ' Td (' + trunc(cell) + ') Tj ET');
      });
      y -= 15;
    });
    pagesContent.push(cmds.join('\n'));

    // Build PDF 1.4 objects
    const objects = [];
    const pageObjNums = [];
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(''); // placeholder for 2 0 obj
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

    let nextObj = 5;
    pagesContent.forEach(streamStr => {
      const pageObj = nextObj++;
      const contObj = nextObj++;
      pageObjNums.push(pageObj);
      objects.push(
        pageObj + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageW + ' ' + pageH + '] ' +
        '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + contObj + ' 0 R >>\nendobj\n'
      );
      objects.push(
        contObj + ' 0 obj\n<< /Length ' + streamStr.length + ' >>\nstream\n' + streamStr + '\nendstream\nendobj\n'
      );
    });

    objects[1] = '2 0 obj\n<< /Type /Pages /Kids [' + pageObjNums.map(n => n + ' 0 R').join(' ') + '] /Count ' + pageObjNums.length + ' >>\nendobj\n';

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach(obj => {
      offsets.push(pdf.length);
      pdf += obj;
    });
    const xrefPos = pdf.length;
    pdf += 'xref\n0 ' + (objects.length + 1) + '\n';
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';

    const blob = new Blob([pdf], { type: 'application/pdf' });
    triggerDownload(blob, filename);
    showToast('Downloaded PDF: ' + filename);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

