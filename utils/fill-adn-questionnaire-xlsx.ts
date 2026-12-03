import JSZip from "jszip"
import type { AdnCellWrite } from "@/utils/adn-questionnaire"

const SHEET_PATH: Record<AdnCellWrite["sheet"], string> = {
  sheet1: "xl/worksheets/sheet1.xml",
  sheet2: "xl/worksheets/sheet2.xml",
  sheet3: "xl/worksheets/sheet3.xml",
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
}

function sharedStringIndex(xml: string, value: string): { xml: string; index: number } {
  const items = [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) =>
    decodeXml([...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join(""))
  )
  const existing = items.indexOf(value)
  if (existing >= 0) return { xml, index: existing }
  const index = items.length
  const count = Number(xml.match(/\scount="(\d+)"/)?.[1] || index)
  const next = xml.replace("</sst>", `<si><t>${escapeXml(value)}</t></si></sst>`)
  const updated = next
    .replace(/\scount="\d+"/, ` count="${count + 1}"`)
    .replace(/uniqueCount="\d+"/, `uniqueCount="${index + 1}"`)
  return { xml: updated, index }
}

function writeCell(xml: string, cell: string, index: number, keepFormula?: boolean): string {
  const pattern = new RegExp(`<c r="${cell}"([^>/]*)(?:/>|>([\\s\\S]*?)</c>)`)
  const found = xml.match(pattern)
  if (!found) return xml
  const attrs = found[1] || ""
  const style = attrs.match(/\ss="[^"]*"/)?.[0] || ""
  const inner = found[2] || ""
  const formula = keepFormula ? inner.match(/<f[^>]*>[\s\S]*?<\/f>|<f[^>]*\/>/)?.[0] || "" : ""
  const replacement = `<c r="${cell}"${style} t="s">${formula}<v>${index}</v></c>`
  return xml.replace(found[0], replacement)
}

function clearNumericZero(xml: string, cell: string): string {
  return xml.replace(
    new RegExp(`<c r="${cell}"(\\s[^>]*?)><v>0</v></c>`),
    `<c r="${cell}"$1/>`
  )
}

export async function fillAdnQuestionnaireWorkbook(
  template: ArrayBuffer,
  writes: AdnCellWrite[]
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(template)
  const stringsFile = zip.file("xl/sharedStrings.xml")
  if (!stringsFile) throw new Error("Questionnaire mist shared strings.")
  let strings = await stringsFile.async("string")
  const bySheet = new Map<string, AdnCellWrite[]>()
  const indexed: { write: AdnCellWrite; index: number }[] = []
  for (const write of writes) {
    const stored = sharedStringIndex(strings, write.value)
    strings = stored.xml
    indexed.push({ write, index: stored.index })
    const path = SHEET_PATH[write.sheet]
    const list = bySheet.get(path) || []
    list.push(write)
    bySheet.set(path, list)
  }
  zip.file("xl/sharedStrings.xml", strings)

  const sheets = new Map<string, string>()
  for (const path of new Set(indexed.map((item) => SHEET_PATH[item.write.sheet]))) {
    const file = zip.file(path)
    if (!file) throw new Error(`Blad ontbreekt: ${path}`)
    sheets.set(path, await file.async("string"))
  }
  for (const item of indexed) {
    const path = SHEET_PATH[item.write.sheet]
    const current = sheets.get(path) || ""
    sheets.set(path, writeCell(current, item.write.cell, item.index, item.write.keepFormula))
  }
  const sheet2 = sheets.get(SHEET_PATH.sheet2)
  if (sheet2) sheets.set(SHEET_PATH.sheet2, clearNumericZero(sheet2, "C12"))

  for (const [path, xml] of sheets) zip.file(path, xml)
  return zip.generateAsync({ type: "uint8array" })
}
