import * as XLSX from 'xlsx'
import type { ParsedSheet, RawRow } from '../types'
import { isIdHeader, preserveId } from './ids'
import { isInstructionSheet } from './detect'
import { normalizeHeader } from './hash'

function cellText(cell: XLSX.CellObject | undefined, header: string): string {
  if (!cell) return ''
  if (isIdHeader(header)) {
    return preserveId(cell.v, cell.w)
  }
  if (cell.w != null && String(cell.w).trim() !== '') return String(cell.w).trim()
  if (cell.v == null) return ''
  if (cell.v instanceof Date) return cell.v.toISOString()
  return String(cell.v).trim()
}

function sheetMatrix(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref']
  if (!ref) return []
  const range = XLSX.utils.decode_range(ref)
  const rows: string[][] = []
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: string[] = []
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c })
      const cell = sheet[addr] as XLSX.CellObject | undefined
      row.push(cellText(cell, ''))
    }
    rows.push(row)
  }
  return rows
}

function findHeaderRow(matrix: string[][]): number {
  let bestIndex = 0
  let bestScore = -1
  matrix.slice(0, 12).forEach((row, index) => {
    const filled = row.filter((cell) => cell.trim()).length
    const unique = new Set(row.map((cell) => normalizeHeader(cell)).filter(Boolean)).size
    const score = filled + unique
    if (filled >= 3 && score > bestScore) {
      bestScore = score
      bestIndex = index
    }
  })
  return bestIndex
}

export function parseWorkbook(buffer: ArrayBuffer, fileName: string): ParsedSheet[] {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellText: true,
    raw: false,
  })

  const sheets: ParsedSheet[] = []
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue
    const matrix = sheetMatrix(sheet)
    if (isInstructionSheet(sheetName, matrix)) {
      sheets.push({
        fileName,
        sheetName,
        headers: [],
        rows: [],
        skippedInstructionSheet: true,
        skippedBlankRows: 0,
      })
      continue
    }

    const headerIndex = findHeaderRow(matrix)
    const rawHeaders = (matrix[headerIndex] ?? []).map((header, index) => header || `列${index + 1}`)
    const headers = rawHeaders.map((header) => header.trim())
    const rows: RawRow[] = []
    let skippedBlankRows = 0

    for (let r = headerIndex + 1; r < matrix.length; r += 1) {
      const row: RawRow = {}
      let filled = 0
      headers.forEach((header, index) => {
        const addr = XLSX.utils.encode_cell({ r, c: index })
        const cell = sheet[addr] as XLSX.CellObject | undefined
        const value = cellText(cell, header)
        row[header] = value
        if (value) filled += 1
      })
      if (filled === 0) {
        skippedBlankRows += 1
        continue
      }
      rows.push(row)
    }

    sheets.push({
      fileName,
      sheetName,
      headers,
      rows,
      skippedInstructionSheet: false,
      skippedBlankRows,
    })
  }
  return sheets
}

export async function parseFile(file: File): Promise<ParsedSheet[]> {
  const buffer = await file.arrayBuffer()
  return parseWorkbook(buffer, file.name)
}

export function workbookFromRows(sheetName: string, headers: string[], rows: Array<Array<string | number>>): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName)
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

export function workbookBufferFromSheets(
  sheets: { name: string; headers: string[]; rows: Array<Array<string | number>> }[],
): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  for (const item of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet([item.headers, ...item.rows])
    XLSX.utils.book_append_sheet(workbook, sheet, item.name.slice(0, 31))
  }
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

export function downloadWorkbook(filename: string, sheets: { name: string; headers: string[]; rows: Array<Array<string | number>> }[]): void {
  const workbook = XLSX.utils.book_new()
  for (const item of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet([item.headers, ...item.rows])
    XLSX.utils.book_append_sheet(workbook, sheet, item.name.slice(0, 31))
  }
  XLSX.writeFile(workbook, filename)
}
