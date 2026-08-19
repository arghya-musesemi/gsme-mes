/**
 * Spreadsheet-safe CSV serialization. Escapes commas, quotes, and CR/LF by
 * wrapping in double quotes and doubling embedded quotes. Guards against
 * formula injection (=, +, -, @ at the start of a cell) by prefixing a
 * single quote, which spreadsheet applications treat as a text marker.
 */
function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return ""
  let s = String(value)
  if (/^[=+\-@]/.test(s)) s = "'" + s
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const lines = [headers.map(escapeCell).join(",")]
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(","))
  }
  return lines.join("\r\n")
}

export function csvResponse(filename: string, headers: string[], rows: (string | number | null)[][]): Response {
  const body = toCsv(headers, rows)
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  })
}
