import type { QuizRoomView } from './quiz-room';

type Cell = string | number | null;
interface Sheet {
  name: string;
  columns: Array<[label: string, width: number]>;
  rows: Cell[][];
}
interface ZipEntry { name: string; data: Uint8Array; }
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships';
const officeRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const excelContent = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const utf8 = new TextEncoder();

function escapeXml(value: string): string {
  // XML 1.0 does not admit control codes or isolated surrogate code units.
  return Array.from(String(value), ch => {
    const n = ch.codePointAt(0)!;
    if ((n < 32 && n !== 9 && n !== 10 && n !== 13) || (n >= 0xd800 && n <= 0xdfff) || n === 0xfffe || n === 0xffff) return '';
    return ch;
  }).join('').slice(0, 32767).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}
function columnName(column: number): string {
  let name = '';
  for (let n = column + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
function cellXml(ref: string, value: Cell, style: number): string {
  if (value === null) return '<c r="' + ref + '" s="' + style + '"/>';
  if (typeof value === 'number' && Number.isFinite(value)) return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
  // Never emit a formula element. Names, answers and event text are untrusted.
  return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + escapeXml(String(value)) + '</t></is></c>';
}
function rowXml(row: number, values: Cell[], style: number, height: number): string {
  return '<row r="' + row + '" ht="' + height + '" customHeight="1">' +
    values.map((value, i) => cellXml(columnName(i) + row, value, style)).join('') + '</row>';
}
function sheetXml(sheet: Sheet, title: string, subtitle: string): string {
  const last = columnName(sheet.columns.length - 1);
  const headerRow = 3;
  const rows = [
    rowXml(1, [title], 1, 38),
    rowXml(2, [subtitle], 2, 30),
    rowXml(headerRow, sheet.columns.map(([label]) => label), 3, 34),
    ...sheet.rows.map((row, i) => {
      const lines = Math.max(1, ...row.map((v, j) => {
        const width = Math.max(5, sheet.columns[j][1] * 0.8);
        return String(v ?? '').split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / width)), 0);
      }));
      return rowXml(i + 4, row, i % 2 === 0 ? 4 : 5, Math.min(185, Math.max(26, lines * 17)));
    }),
  ].join('');
  return xmlHeader + '<worksheet xmlns="' + main + '"><dimension ref="A1:' + last + (headerRow + sheet.rows.length) +
    '"/><sheetViews><sheetView workbookViewId="0" rightToLeft="1" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="24"/><cols>' + sheet.columns.map(([, width], i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>').join('') +
    '</cols><sheetData>' + rows + '</sheetData><autoFilter ref="A3:' + last + (headerRow + sheet.rows.length) + '"/><mergeCells count="2"><mergeCell ref="A1:' + last +
    '1"/><mergeCell ref="A2:' + last + '2"/></mergeCells><pageMargins left=".25" right=".25" top=".5" bottom=".5" header=".2" footer=".2"/></worksheet>';
}
function stylesXml(): string {
  function font(size: number, color: string, bold = false) {
    return '<font>' + (bold ? '<b/>' : '') + '<sz val="' + size + '"/><color rgb="FF' + color + '"/><name val="Tahoma"/></font>';
  }
  function fill(color: string) { return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + color + '"/><bgColor indexed="64"/></patternFill></fill>'; }
  function xf(fontId: number, fillId: number) {
    return '<xf numFmtId="0" fontId="' + fontId + '" fillId="' + fillId + '" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1" readingOrder="2"/></xf>';
  }
  return xmlHeader + '<styleSheet xmlns="' + main + '"><fonts count="4">' +
    font(11, '272638') + font(18, 'FFFFFF', true) + font(11, '525164') + font(11, 'FFFFFF', true) + '</fonts>' +
    '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    fill('443264') + fill('F0EDF8') + fill('646082') + fill('F7F7FA') + '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6">' + xf(0, 0) + xf(1, 2) + xf(2, 3) + xf(3, 4) + xf(0, 0) + xf(0, 5) +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}
const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function join(chunks: Uint8Array[]): Uint8Array {
  const file = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { file.set(chunk, offset); offset += chunk.length; }
  return file;
}
// The stored ZIP method is part of the OOXML container standard and requires no browser-side extension.
function zip(entries: ZipEntry[]): Uint8Array {
  const locals: Uint8Array[] = [], directory: Uint8Array[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const filename = utf8.encode(name), checksum = crc32(data);
    const local = new Uint8Array(30 + filename.length), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
    l.setUint16(12, 0x21, true); l.setUint32(14, checksum, true); l.setUint32(18, data.length, true);
    l.setUint32(22, data.length, true); l.setUint16(26, filename.length, true); local.set(filename, 30);
    const central = new Uint8Array(46 + filename.length), c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true); c.setUint32(16, checksum, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, filename.length, true);
    c.setUint32(42, offset, true); central.set(filename, 46);
    locals.push(local, data); directory.push(central); offset += local.length + data.length;
  }
  const tail = new Uint8Array(22), t = new DataView(tail.buffer);
  t.setUint32(0, 0x06054b50, true); t.setUint16(8, entries.length, true); t.setUint16(10, entries.length, true);
  t.setUint32(12, directory.reduce((n, file) => n + file.length, 0), true); t.setUint32(16, offset, true);
  return join([...locals, ...directory, tail]);
}
function asSeconds(ms: number | null): number | null {
  return ms === null || !Number.isFinite(ms) ? null : Math.round(ms / 10) / 100;
}
function riyadhTime(time: number): string {
  const date = new Date(time + 3 * 3600 * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 19).replace('T', ' ') : '';
}
function quizSheets(view: QuizRoomView): Sheet[] {
  const teamName = (id: string | null) => id ? (view.teams.find(t => t.id === id)?.name || id) : '';
  const playerName = (id: string) => view.players.find(p => p.id === id)?.name || id;
  const standings = [...view.scores].sort((a, b) => Number(view.winnerIds.includes(b.id)) - Number(view.winnerIds.includes(a.id)));
  const legacyHints=standings.some(t=>t.stats.hints>0);
  const hintColumns:Array<[string,number]>=legacyHints?[['التلميحات',15]]:[];
  return [
    {
      name: 'الترتيب',
      columns: [['المركز', 12], ['الفريق', 26], ['النقاط', 14], ['حالة الفوز', 20], ['إجابات صحيحة', 17], ['إجابات خاطئة', 17], ...hintColumns, ['التمريرات', 15], ['السرقات الناجحة', 20], ['متوسط زمن الإجابة الصحيحة (ث)', 25]],
      rows: standings.map((team, i) => [view.winnerIds.includes(team.id) ? 1 : i + 1, team.name, team.score, view.winnerIds.includes(team.id) ? (view.winnerIds.length > 1 ? 'فوز مشترك' : 'فائز') : '', team.stats.correct, team.stats.wrong, ...(legacyHints?[team.stats.hints]:[]), team.stats.passes, team.stats.steals, team.stats.correct ? asSeconds(team.stats.responseMs / team.stats.correct) : null]),
    },
    {
      name: 'الجولات',
      columns: [['الجولة', 13], ['عدد الأسئلة المحتسبة', 21], ['الفريق', 27], ['مجموع النقاط عند نهاية الجولة', 28]],
      rows: view.roundSummaries.flatMap(r => r.scores.map(t => [r.round, r.answered, teamName(t.teamId), t.score])),
    },
    {
      name: 'الأسئلة',
      columns: [['الجولة', 12], ['السؤال رقم', 13], ['نص السؤال', 54], ['الجواب المعتمد', 36], ['التفسير', 42], ['صاحب الدور', 22], ['الفريق الفائز بالسؤال', 25], ['قيمة السؤال', 16], ['النقاط الممنوحة', 18], ['الحكم', 30], ['سرقة', 12], ['زمن الإجابة (ث)', 19]],
      rows: view.history.map(h => [h.round, h.number, h.question, h.answer, h.explanation, teamName(h.teamId), teamName(h.winnerId), h.value, h.points, h.outcome, h.stolen ? 'نعم' : 'لا', asSeconds(h.elapsedMs)]),
    },
    {
      name: 'إجابات الجوال',
      columns: [['الجولة', 12], ['السؤال رقم', 13], ['الفريق', 25], ['اللاعب', 25], ['الإجابة المرسلة', 50], ['وقت الإرسال (الرياض)', 26], ['الزمن منذ الفتح (ث)', 22]],
      rows: view.history.flatMap(h => h.submissions.map(a => [h.round, h.number, teamName(a.teamId), playerName(a.playerId), a.text, riyadhTime(a.at), asSeconds(a.elapsedMs)])),
    },
    {
      name: 'اللاعبون',
      columns: [['اسم اللاعب', 30], ['الفريق', 30], ['الدور', 18]],
      rows: view.players.map(p => [p.name, teamName(p.teamId) || 'لم يُحدّد', p.captain ? 'قائد' : 'لاعب']),
    },
    {
      name: 'سجل الأحداث',
      columns: [['الترتيب', 14], ['وقت الحدث (الرياض)', 26], ['الجولة', 14], ['القرار أو سبب التعديل', 85]],
      rows: view.log.map(event => [event.seq, riyadhTime(event.at), event.round, event.text]),
    },
  ];
}
export function buildQuizWorkbook(code: string, view: QuizRoomView): Uint8Array {
  if (!['result', 'roundEnd', 'finished'].includes(view.phase)) throw new Error('يُتاح تصدير النتائج بعد اعتماد السؤال أو نهاية الجولة.');
  const sheets = quizSheets(view);
  const parts: ZipEntry[] = [];
  const add = (name: string, xml: string) => parts.push({ name, data: utf8.encode(xml) });
  add('[Content_Types].xml', xmlHeader + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + excelContent + '.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + excelContent + '.styles+xml"/>' +
    sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + excelContent + '.worksheet+xml"/>').join('') + '</Types>');
  add('_rels/.rels', xmlHeader + '<Relationships xmlns="' + packageRel + '"><Relationship Id="rId1" Type="' + officeRel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  add('xl/workbook.xml', xmlHeader + '<workbook xmlns="' + main + '" xmlns:r="' + officeRel + '"><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
    sheets.map((s, i) => '<sheet name="' + escapeXml(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  add('xl/_rels/workbook.xml.rels', xmlHeader + '<Relationships xmlns="' + packageRel + '">' +
    sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + officeRel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
    '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + officeRel + '/styles" Target="styles.xml"/></Relationships>');
  add('xl/styles.xml', stylesXml());
  const subtitle = 'رمز الجلسة ' + code + '    ·    الجولة ' + view.round + ' من ' + view.options.rounds + '    ·    ' + (view.phase === 'finished' ? 'نتيجة نهائية' : 'نتيجة حتى هذه المرحلة');
  for (const [index, sheet] of sheets.entries()) add('xl/worksheets/sheet' + (index + 1) + '.xml', sheetXml(sheet, view.title + '  |  ' + sheet.name, subtitle));
  return zip(parts);
}
