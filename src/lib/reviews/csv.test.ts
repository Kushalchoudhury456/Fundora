import assert from "node:assert/strict";
import test from "node:test";
import { serializeCsv, serializeCsvCell } from "./csv";

test("serializes headers, text and numbers with every field quoted", () => {
  const csv = serializeCsv(
    ["Organization", "Impact"],
    [["Green Futures", 4]],
  );
  assert.equal(csv, '\uFEFF"Organization","Impact"\r\n"Green Futures","4"\r\n');
});

test("starts with a UTF-8 BOM and uses CRLF line endings only between records", () => {
  const csv = serializeCsv(["A"], [["x"], ["y"]]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv.slice(1), '"A"\r\n"x"\r\n"y"\r\n');
  assert.equal(csv.replaceAll("\r\n", "").includes("\n"), false);
});

test("escapes commas and doubles embedded quotes", () => {
  assert.equal(serializeCsvCell('Say "hello", world'), '"Say ""hello"", world"');
});

test("preserves multiline comments inside one quoted field", () => {
  const csv = serializeCsv(["Comments"], [["line one\nline two\r\nline three"]]);
  assert.equal(csv, '\uFEFF"Comments"\r\n"line one\nline two\r\nline three"\r\n');
});

test("preserves Unicode text", () => {
  assert.equal(serializeCsvCell("Café — 教育 🌱"), '"Café — 教育 🌱"');
});

test("writes null and undefined as empty quoted fields", () => {
  assert.equal(serializeCsvCell(null), '""');
  assert.equal(serializeCsvCell(undefined), '""');
});

test("prefixes every dangerous formula prefix with an apostrophe", () => {
  for (const prefix of ["=", "+", "-", "@", "\t", "\r"]) {
    assert.equal(
      serializeCsvCell(`${prefix}SUM(1,2)`),
      `"'${prefix}SUM(1,2)"`,
      JSON.stringify(prefix),
    );
  }
});

test("detects dangerous prefixes behind whitespace or control characters", () => {
  for (const lead of [" ", "  ", "\u00a0", "\u2003", "\u0000", "\u0001", "\u001f", "\u007f", " \t ", "\n"]) {
    const output = serializeCsvCell(`${lead}=cmd|' /C calc'!A0`);
    assert.ok(
      output.startsWith(`"'${lead}=`),
      `unsafe lead ${JSON.stringify(lead)} was not neutralized`,
    );
  }
});

test("neutralizes formulas preceded by C1 control characters", () => {
  for (const codePoint of [0x80, 0x85, 0x9f]) {
    const lead = String.fromCharCode(codePoint);
    for (const prefix of ["=", "+", "-", "@"]) {
      const value = `${lead}${prefix}1+1`;
      assert.equal(serializeCsvCell(value), '"' + "'" + value + '"');
    }
  }
});

test("neutralizes formulas in headers as well as rows", () => {
  const csv = serializeCsv(["=HEADER"], [["+row"]]);
  assert.equal(csv, '\uFEFF"\'=HEADER"\r\n"\'+row"\r\n');
});

test("does not alter safe text, including prefixes in the middle", () => {
  for (const value of ["Plain", "a=b", "x+y", "name@example.org", "", "   ", "5 - 3"]) {
    assert.equal(serializeCsvCell(value), `"${value}"`);
  }
});

test("leaves numeric values unchanged, including negatives and decimals", () => {
  assert.equal(serializeCsvCell(5), '"5"');
  assert.equal(serializeCsvCell(0), '"0"');
  assert.equal(serializeCsvCell(-1), '"-1"');
  assert.equal(serializeCsvCell(3.5), '"3.5"');
});

test("rejects non-finite numbers", () => {
  assert.throws(() => serializeCsvCell(Number.NaN), RangeError);
  assert.throws(() => serializeCsvCell(Number.POSITIVE_INFINITY), RangeError);
});

test("escapes quotes after applying the formula prefix", () => {
  assert.equal(serializeCsvCell('=A("x")'), `"'=A(""x"")"`);
});
