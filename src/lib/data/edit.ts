/** Editing the rows of a result, when it is one table's rows with a primary key. */
import type { EngineId, QueryResult, Table } from '../api'

type TableColumn = Table['columns'][number]

export interface EditTarget {
  table: Table
  /** The table's column behind each column of the result */
  columns: TableColumn[]
  /** Positions in the result of the primary key columns */
  keys: number[]
}

const NAME = String.raw`(?:"[^"]+"|` + '`[^`]+`' + String.raw`|\[[^\]]+\]|\w+)`
const SELECT = new RegExp(
  String.raw`^\s*select\s+([\s\S]+?)\s+from\s+(${NAME}(?:\s*\.\s*${NAME})*)\s*(?:where\b[\s\S]*?)?(?:order\s+by\b[\s\S]*?)?(?:limit\b[\s\S]*?)?;?\s*$`,
  'i',
)
// Anything that can combine rows, so a result row is no longer one table row
const COMBINING = /\b(join|union|intersect|except|group\s+by|having|distinct)\b|^\s*select\s+(top\s+\d+\s+)?distinct/i

const unquote = (name: string) => name.replace(/^["`[]|["`\]]$/g, '')

/** The table a result came from and what identifies its rows, or null when it is not editable. */
export function findEditTarget(script: string, result: QueryResult, tables: Table[]): EditTarget | null {
  const sql = script.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--.*$/gm, ' ').trim().replace(/;\s*$/, '')
  if (sql.includes(';') || COMBINING.test(sql)) return null
  const found = SELECT.exec(sql)
  if (!found) return null
  const wanted = found[2].split('.').map((part) => unquote(part.trim()).toLowerCase())
  // A schema or database in front of the name is allowed, the table is the last part
  const table = tables.find((one) => !one.view && one.name.toLowerCase().split('.').pop() === wanted.at(-1))
  if (!table) return null
  const columns = result.columns.map((column) => table.columns.find((one) => one.name.toLowerCase() === column.name.toLowerCase()))
  if (columns.some((column) => !column)) return null
  const pk = table.columns.filter((column) => column.pk)
  if (!pk.length) return null
  const keys = pk.map((column) => columns.indexOf(column))
  return keys.includes(-1) ? null : { table, columns: columns as TableColumn[], keys }
}

export function quoteName(engine: EngineId, name: string) {
  if (engine === 'mysql') return `\`${name.replace(/`/g, '``')}\``
  if (engine === 'mssql') return name.split('.').map((part) => `[${part.replace(/]/g, ']]')}]`).join('.')
  return `"${name.replace(/"/g, '""')}"`
}

/** The grid gets long values cut to 500 characters and binary ones as a size, so neither may be written back. */
const isPartial = (value: string | null) =>
  value !== null && (/^<\d+ bytes>$/.test(value) || (value.endsWith('...') && [...value].length === 503))

/** Why this cell cannot be edited in the grid, or null when it can */
export function lockedBecause(target: EditTarget, row: (string | null)[], column: number) {
  if (target.keys.some((at) => isPartial(row[at]))) return 'The key of this row is too long to find it again. Change it with an UPDATE statement.'
  if (isPartial(row[column])) return 'Only part of this value is shown, so editing it here would lose the rest. Change it with an UPDATE statement.'
  return null
}

const NUMBER_KIND = /int|real|floa|doub|num|dec|money|bit/i

/** Whether each column takes numbers. One that is all NULL says nothing itself, so its type decides. */
export const takesNumbers = (target: EditTarget, result: QueryResult) =>
  result.columns.map((column, at) =>
    result.rows.every((row) => row[at] === null) ? NUMBER_KIND.test(target.columns[at].kind) : column.numeric,
  )

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i

/** A value as SQL text. Throws a sentence for the user when a number column gets other text. */
export function literal(engine: EngineId, value: string | null, numeric: boolean) {
  if (value === null) return 'NULL'
  if (numeric) {
    const text = value.trim()
    if (!NUMBER.test(text)) throw new Error('This column holds numbers. Type a number, or clear it for NULL.')
    return text
  }
  const text = engine === 'mysql' ? value.replace(/\\/g, '\\\\') : value
  const quoted = `'${text.replace(/'/g, "''")}'`
  return engine === 'mssql' ? `N${quoted}` : quoted
}

function where(engine: EngineId, target: EditTarget, row: (string | null)[], numeric: boolean[]) {
  return target.keys
    .map((at) => `${quoteName(engine, target.columns[at].name)} = ${literal(engine, row[at], numeric[at])}`)
    .join(' AND ')
}

export function updateSql(
  engine: EngineId,
  target: EditTarget,
  numeric: boolean[],
  row: (string | null)[],
  column: number,
  value: string | null,
) {
  const set = `${quoteName(engine, target.columns[column].name)} = ${literal(engine, value, numeric[column])}`
  return `UPDATE ${quoteName(engine, target.table.name)} SET ${set} WHERE ${where(engine, target, row, numeric)}`
}

export function deleteSql(engine: EngineId, target: EditTarget, numeric: boolean[], row: (string | null)[]) {
  return `DELETE FROM ${quoteName(engine, target.table.name)} WHERE ${where(engine, target, row, numeric)}`
}
