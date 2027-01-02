import { db } from '../db';
import type { Category, CategoryType, Transaction, VerdictType } from '../types';
import { getSavedCategoryIconKey } from './categoryIcons';
import { uuid } from './format';

export interface ExcelImportPreview {
  categories: Category[];
  transactions: Transaction[];
  skippedRows: number;
  dateRange: { min: string; max: string } | null;
}

const VALID_TYPES = new Set<CategoryType>(['Income', 'Expense', 'Investment', 'Other']);
const VALID_VERDICTS = new Set<VerdictType>(['Worth it', 'Unsure', 'Regret']);

function readUint16(dv: DataView, offset: number): number {
  return dv.getUint16(offset, true);
}

function readUint32(dv: DataView, offset: number): number {
  return dv.getUint32(offset, true);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy);
  void writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD) record
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32(dv, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Not a valid .xlsx file (ZIP directory not found).');
  }

  const cdCount = readUint16(dv, eocdOffset + 10);
  let cdOffset = readUint32(dv, eocdOffset + 16);
  const files = new Map<string, string>();

  for (let i = 0; i < cdCount; i++) {
    if (readUint32(dv, cdOffset) !== 0x02014b50) break;
    const method = readUint16(dv, cdOffset + 10);
    const compSize = readUint32(dv, cdOffset + 20);
    const nameLen = readUint16(dv, cdOffset + 28);
    const extraLen = readUint16(dv, cdOffset + 30);
    const commentLen = readUint16(dv, cdOffset + 32);
    const localHeaderOffset = readUint32(dv, cdOffset + 42);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Only decode XML files needed for workbook/sheets/sharedStrings
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;

    const lfhNameLen = readUint16(dv, localHeaderOffset + 26);
    const lfhExtraLen = readUint16(dv, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    let outBytes: Uint8Array;
    if (method === 0) {
      outBytes = rawSlice;
    } else if (method === 8) {
      outBytes = await inflateRaw(rawSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) in .xlsx file.`);
    }
    files.set(name, decoder.decode(outBytes));
  }

  return files;
}

function colLettersToIndex(col: string): number {
  let idx = 0;
  for (let i = 0; i < col.length; i++) {
    idx = idx * 26 + (col.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const sis = doc.getElementsByTagName('si');
  const out: string[] = [];
  for (let i = 0; i < sis.length; i++) {
    const ts = sis[i].getElementsByTagName('t');
    let text = '';
    for (let j = 0; j < ts.length; j++) {
      text += ts[j].textContent ?? '';
    }
    out.push(text);
  }
  return out;
}

function resolveSheetPaths(files: Map<string, string>): Map<string, string> {
  const result = new Map<string, string>();
  const wbXml = files.get('xl/workbook.xml');
  const relsXml = files.get('xl/_rels/workbook.xml.rels');
  if (!wbXml) return result;

  const relTargets = new Map<string, string>();
  if (relsXml) {
    const rDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    const rels = rDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < rels.length; i++) {
      const id = rels[i].getAttribute('Id') ?? '';
      let target = rels[i].getAttribute('Target') ?? '';
      if (target.startsWith('/')) target = target.slice(1);
      else if (!target.startsWith('xl/')) target = `xl/${target}`;
      relTargets.set(id, target);
    }
  }

  const wbDoc = new DOMParser().parseFromString(wbXml, 'application/xml');
  const sheets = wbDoc.getElementsByTagName('sheet');
  for (let i = 0; i < sheets.length; i++) {
    const name = (sheets[i].getAttribute('name') ?? '').trim();
    const rId =
      sheets[i].getAttribute('r:id') ??
      sheets[i].getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id'
      ) ??
      '';
    const target = relTargets.get(rId) ?? `xl/worksheets/sheet${i + 1}.xml`;
    if (name && files.has(target)) {
      result.set(name.toLowerCase(), target);
    }
  }
  return result;
}

function parseSheetRows(xml: string, sharedStrings: string[]): string[][] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rowEls = doc.getElementsByTagName('row');
  const rows: string[][] = [];
  for (let i = 0; i < rowEls.length; i++) {
    const cellEls = rowEls[i].getElementsByTagName('c');
    const row: string[] = [];
    for (let j = 0; j < cellEls.length; j++) {
      const c = cellEls[j];
      const ref = c.getAttribute('r') ?? '';
      const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
      const colIdx = letters ? colLettersToIndex(letters) : j;
      const type = c.getAttribute('t');
      let value = '';
      if (type === 's') {
        const vEl = c.getElementsByTagName('v')[0];
        const sIdx = vEl ? Number(vEl.textContent ?? '') : NaN;
        value = Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? '') : '';
      } else if (type === 'inlineStr') {
        const ts = c.getElementsByTagName('t');
        for (let k = 0; k < ts.length; k++) {
          value += ts[k].textContent ?? '';
        }
      } else {
        const vEl = c.getElementsByTagName('v')[0];
        value = vEl?.textContent ?? '';
      }
      while (row.length <= colIdx) row.push('');
      row[colIdx] = value.trim();
    }
    rows.push(row);
  }
  return rows;
}

function parseExcelDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const num = Number(s);
  if (Number.isFinite(num) && num > 20000 && num < 80000) {
    // Excel serial date (1900 system with Lotus 1-2-3 leap-year offset)
    const epochMs = Date.UTC(1899, 11, 30);
    const dt = new Date(epochMs + Math.round(num) * 86400 * 1000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  // Try DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return null;
}

function normalizeType(raw: string, fallback: CategoryType = 'Expense'): CategoryType {
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'income') return 'Income';
  if (cleaned === 'expense') return 'Expense';
  if (cleaned === 'investment') return 'Investment';
  if (cleaned === 'other') return 'Other';
  return VALID_TYPES.has(fallback) ? fallback : 'Expense';
}

function normalizeVerdict(raw: string): VerdictType | null {
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'worth it') return 'Worth it';
  if (cleaned === 'unsure') return 'Unsure';
  if (cleaned === 'regret') return 'Regret';
  return VALID_VERDICTS.has(raw as VerdictType) ? (raw as VerdictType) : null;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const idx = lower.indexOf(c);
    if (idx >= 0) return idx;
  }
  return -1;
}

export async function parseTransactionsCategoriesXlsx(
  buffer: ArrayBuffer
): Promise<ExcelImportPreview> {
  const files = await unzipXlsx(buffer);
  const sharedStrings = parseSharedStrings(files.get('xl/sharedStrings.xml'));
  const sheetPaths = resolveSheetPaths(files);

  const txPath =
    sheetPaths.get('transaction') ??
    sheetPaths.get('transactions') ??
    sheetPaths.get('ledger');
  const catPath =
    sheetPaths.get('category') ??
    sheetPaths.get('categories');

  if (!txPath) {
    throw new Error('Could not find a "Transaction" or "Transactions" sheet in the workbook.');
  }

  const now = Date.now();
  const catByLower = new Map<string, Category>();

  // 1. Parse Category sheet if present (deduplicate case-insensitively)
  if (catPath) {
    const catRows = parseSheetRows(files.get(catPath)!, sharedStrings);
    if (catRows.length > 0) {
      const header = catRows[0];
      const nameIdx = Math.max(
        0,
        findHeaderIndex(header, ['category name', 'category', 'name'])
      );
      const typeIdx = Math.max(1, findHeaderIndex(header, ['type']));
      for (let i = 1; i < catRows.length; i++) {
        const row = catRows[i];
        const rawName = (row[nameIdx] ?? '').trim();
        if (!rawName) continue;
        const key = rawName.toLowerCase();
        if (catByLower.has(key)) continue;
        const type = normalizeType(row[typeIdx] ?? '');
        catByLower.set(key, {
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          name: rawName,
          type,
          archived: false,
        });
      }
    }
  }

  // 2. Parse Transaction sheet
  const txRows = parseSheetRows(files.get(txPath)!, sharedStrings);
  if (txRows.length < 2) {
    throw new Error('The Transaction sheet has no data rows.');
  }
  const txHeader = txRows[0];
  const dateIdx = findHeaderIndex(txHeader, ['date']);
  const descIdx = findHeaderIndex(txHeader, ['description', 'note', 'notes', 'details']);
  const amtIdx = findHeaderIndex(txHeader, ['amount']);
  const catIdx = findHeaderIndex(txHeader, ['category', 'category name']);
  const typeIdx = findHeaderIndex(txHeader, ['type']);
  const verdictIdx = findHeaderIndex(txHeader, ['verdict']);

  if (dateIdx < 0 || amtIdx < 0 || catIdx < 0) {
    throw new Error(
      'Transaction sheet must contain "Date", "Amount", and "Category" columns.'
    );
  }

  const transactions: Transaction[] = [];
  let skippedRows = 0;
  let minDate = '';
  let maxDate = '';

  for (let i = 1; i < txRows.length; i++) {
    const row = txRows[i];
    const dateStr = parseExcelDate(row[dateIdx] ?? '');
    const amtRaw = (row[amtIdx] ?? '').replace(/,/g, '').trim();
    const amount = Number(amtRaw);
    const rawCat = (row[catIdx] ?? '').trim();

    if (!dateStr || !Number.isFinite(amount) || amount <= 0 || !rawCat) {
      // Ignore completely empty trailing rows from skippedRows count
      if (row.some((cell) => cell.trim() !== '')) {
        skippedRows++;
      }
      continue;
    }

    const catKey = rawCat.toLowerCase();
    const rawType = typeIdx >= 0 ? (row[typeIdx] ?? '') : '';
    let category = catByLower.get(catKey);
    if (!category) {
      const inferredType = normalizeType(rawType, 'Expense');
      category = {
        id: uuid(),
        createdAt: now,
        updatedAt: now,
        name: rawCat,
        type: inferredType,
        archived: false,
      };
      catByLower.set(catKey, category);
    }

    const txType = rawType.trim() ? normalizeType(rawType, category.type) : category.type;
    const desc = (descIdx >= 0 ? (row[descIdx] ?? '') : '').trim() || category.name;
    const verdict = verdictIdx >= 0 ? normalizeVerdict(row[verdictIdx] ?? '') : null;

    if (!minDate || dateStr < minDate) minDate = dateStr;
    if (!maxDate || dateStr > maxDate) maxDate = dateStr;

    transactions.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date: dateStr,
      description: desc,
      amount: Math.round(amount * 100) / 100,
      categoryName: category.name,
      type: txType,
      verdict,
      source: 'manual',
    });
  }

  if (transactions.length === 0) {
    throw new Error('No valid transactions were found in the workbook.');
  }

  return {
    categories: Array.from(catByLower.values()),
    transactions,
    skippedRows,
    dateRange: minDate && maxDate ? { min: minDate, max: maxDate } : null,
  };
}

/**
 * Replaces ONLY the `categories` and `transactions` tables atomically.
 * Preserves existing custom category icon assignments (matched case-insensitively)
 * and leaves Money Calendar, Promises, Streaks, Round Up, Settings, Health,
 * Retirement, and App Lock completely untouched.
 */
export async function replaceTransactionsAndCategories(
  preview: ExcelImportPreview
): Promise<void> {
  // Capture existing custom icon keys before clearing categories
  const existingCats = await db.categories.toArray();
  const iconByLower = new Map<string, string>();
  for (const c of existingCats) {
    const key = c.iconKey ?? getSavedCategoryIconKey(c.id);
    if (key) iconByLower.set(c.name.trim().toLowerCase(), key);
  }

  const categoriesToSave: Category[] = preview.categories.map((c) => {
    const preserved = iconByLower.get(c.name.trim().toLowerCase());
    return preserved ? { ...c, iconKey: preserved } : c;
  });

  await db.transaction('rw', db.categories, db.transactions, async () => {
    await db.categories.clear();
    await db.transactions.clear();
    await db.categories.bulkPut(categoriesToSave);
    await db.transactions.bulkPut(preview.transactions);
  });
}
