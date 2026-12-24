import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { PassThrough, Readable } from 'node:stream';
import ExcelJS from 'exceljs';

// Exercise the dependency overrides through ExcelJS and its actual consumers.
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet('Results');
sheet.addRow(['Candidate', 'Score']);
sheet.addRow(['Example', 42]);
sheet.getCell('B2').numFmt = '0.00';
sheet.addConditionalFormatting({
  ref: 'B2', rules: [{type: 'dataBar', minLength: 0, maxLength: 100,
    cfvo: [{type: 'min'}, {type: 'max'}], color: {argb: 'FF00AA00'}}],
});
const bytes = await workbook.xlsx.writeBuffer();
const restored = new ExcelJS.Workbook();
await restored.xlsx.load(bytes);
assert.equal(restored.getWorksheet('Results').getCell('B2').value, 42);
assert.equal(restored.getWorksheet('Results').getCell('B2').numFmt, '0.00');
assert.equal(restored.getWorksheet('Results').conditionalFormattings.length, 1);

// Streaming writer uses archiver; streaming reader uses the patched unzipper.
const output = new PassThrough();
const chunks = [];
output.on('data', chunk => chunks.push(chunk));
const writer = new ExcelJS.stream.xlsx.WorkbookWriter({stream: output, useSharedStrings: true});
const streamedSheet = writer.addWorksheet('Streamed');
streamedSheet.addRow(['Example', 42]).commit();
await writer.commit();
const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([Buffer.concat(chunks)]), {
  sharedStrings: 'cache', worksheets: 'emit',
});
let rows = 0;
for await (const worksheet of reader) {
  for await (const row of worksheet) {
    assert.equal(row.getCell(1).value, 'Example');
    assert.equal(row.getCell(2).value, 42);
    rows++;
  }
}
assert.equal(rows, 1);

// The older archiver-utils API must still work with the patched glob major.
const excelRequire = createRequire(import.meta.resolve('exceljs'));
const archiverRequire = createRequire(excelRequire.resolve('archiver'));
const utils = archiverRequire('archiver-utils');
assert.deepEqual(utils.file.expand({cwd: process.cwd()}, 'package.json'), ['package.json']);
assert.deepEqual(utils.file.expand({cwd: process.cwd(), ignore: ['package.json']}, 'package.json'), []);
console.log('ExcelJS workbook, formatting, streaming, and glob compatibility checks passed.');
