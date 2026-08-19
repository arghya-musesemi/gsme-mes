import { describe, expect, it } from "vitest"
import { toCsv } from "./csv"

describe("toCsv", () => {
  it("joins headers and rows with CRLF", () => {
    const out = toCsv(["A", "B"], [[1, "x"]])
    expect(out).toBe("A,B\r\n1,x")
  })

  it("quotes cells containing commas", () => {
    const out = toCsv(["A"], [["a,b"]])
    expect(out).toBe('A\r\n"a,b"')
  })

  it("quotes and doubles embedded quotes", () => {
    const out = toCsv(["A"], [['say "hi"']])
    expect(out).toBe('A\r\n"say ""hi"""')
  })

  it("quotes cells containing CR or LF", () => {
    const out = toCsv(["A"], [["line1\nline2"]])
    expect(out).toBe('A\r\n"line1\nline2"')
  })

  it("renders null and undefined as empty cells", () => {
    const out = toCsv(["A", "B"], [[null, "x"]])
    expect(out).toBe("A,B\r\n,x")
  })

  it("prefixes formula-looking cells to prevent spreadsheet injection", () => {
    for (const dangerous of ["=SUM(A1)", "+1+1", "-1+1", "@cmd"]) {
      const out = toCsv(["A"], [[dangerous]])
      expect(out).toBe(`A\r\n'${dangerous}`)
    }
  })

  it("does not prefix ordinary numeric or text cells", () => {
    const out = toCsv(["A", "B"], [[42, "Phoenix"]])
    expect(out).toBe("A,B\r\n42,Phoenix")
  })

  it("handles an empty row set", () => {
    const out = toCsv(["A", "B"], [])
    expect(out).toBe("A,B")
  })
})
