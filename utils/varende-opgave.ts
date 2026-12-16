import { format } from "date-fns"
import { nl } from "date-fns/locale"
import { countsAsTotalCrewMember, parseCrewDate } from "@/utils/crew-filters"
import { getFirmaInvoiceDetails } from "@/utils/firma-invoice-details"

/** Zelfde firma-volgorde als bij een nieuw bemanningslid. */
export const VARENDE_FIRMS = [
  "Bamalite S.A.",
  "Alcina S.A.",
  "Europe Shipping AG.",
  "Brugo Shipping SARL.",
  "Devel Shipping S.A.",
] as const

export type Geslacht = "man" | "vrouw"

export function peildatumDate(year: number): Date {
  return new Date(year, 11, 31, 12, 0, 0)
}

export function peildatumLabel(year: number): string {
  return format(peildatumDate(year), "d MMMM yyyy", { locale: nl })
}

function dayTime(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
}

/** Zelfde selectie als de lijsten op Medische keuringen. */
export function isMedicalKeuringCrew(member: any, asOf?: Date): boolean {
  if (!countsAsTotalCrewMember(member, asOf)) return false
  if (member?.is_student && member?.education_type === "BOL") return false
  return true
}

export function geslachtOf(member: any): Geslacht | null {
  const value = String(member?.geslacht || "").toLowerCase()
  if (value === "man" || value === "vrouw") return value
  return null
}

export function isKantoor(member: any): boolean {
  return member?.is_kantoor === true
}

/**
 * In dienst op de peildatum.
 * Uit dienst telt vanaf de dag ná out_of_service_date, dezelfde regel als elders.
 */
export function inDienstOp(member: any, peildatum: Date): boolean {
  const start = parseCrewDate(member?.in_dienst_vanaf)
  if (start && dayTime(start) > dayTime(peildatum)) return false
  const out = parseCrewDate(member?.out_of_service_date)
  if (out && dayTime(peildatum) > dayTime(out)) return false
  return true
}

export function buitenDienstReden(member: any, peildatum: Date): string {
  const start = parseCrewDate(member?.in_dienst_vanaf)
  if (start && dayTime(start) > dayTime(peildatum)) {
    return `In dienst vanaf ${format(start, "dd-MM-yyyy")}`
  }
  const out = parseCrewDate(member?.out_of_service_date)
  if (out && dayTime(peildatum) > dayTime(out)) {
    return `Uit dienst ${format(out, "dd-MM-yyyy")}`
  }
  return "Niet in dienst op de peildatum"
}

export function firmKey(company: unknown): string {
  const raw = String(company || "").trim()
  if (!raw) return ""
  const known = VARENDE_FIRMS.find((name) => name.toLowerCase() === raw.toLowerCase())
  if (known) return known
  const details = getFirmaInvoiceDetails(raw)
  if (details) {
    const byOfficialName = VARENDE_FIRMS.find((name) => getFirmaInvoiceDetails(name)?.name === details.name)
    if (byOfficialName) return byOfficialName
  }
  return raw
}

export function firmLabel(key: string): string {
  if (!key) return "Geen firma"
  return getFirmaInvoiceDetails(key)?.name || key
}

export type FirmBucket = {
  key: string
  label: string
  varend: any[]
  kantoor: any[]
  buitenDienst: any[]
}

export function crewDisplayName(member: any): string {
  const name = `${member?.first_name || ""} ${member?.last_name || ""}`.trim()
  return name || "Naam onbekend"
}

function byDisplayName(a: any, b: any): number {
  return crewDisplayName(a).localeCompare(crewDisplayName(b), "nl")
}

export function buildFirmBuckets(crew: any[], peildatum: Date): FirmBucket[] {
  const map = new Map<string, FirmBucket>()
  const ensure = (key: string) => {
    let bucket = map.get(key)
    if (!bucket) {
      bucket = { key, label: firmLabel(key), varend: [], kantoor: [], buitenDienst: [] }
      map.set(key, bucket)
    }
    return bucket
  }

  for (const firm of VARENDE_FIRMS) ensure(firm)

  for (const member of crew || []) {
    if (!isMedicalKeuringCrew(member, peildatum)) continue
    const bucket = ensure(firmKey(member?.company))
    if (!inDienstOp(member, peildatum)) {
      bucket.buitenDienst.push(member)
    } else if (isKantoor(member)) {
      bucket.kantoor.push(member)
    } else {
      bucket.varend.push(member)
    }
  }

  const extraKeys = Array.from(map.keys())
    .filter((key) => key && !(VARENDE_FIRMS as readonly string[]).includes(key))
    .sort((a, b) => firmLabel(a).localeCompare(firmLabel(b), "nl"))

  const ordered = [
    ...VARENDE_FIRMS,
    ...extraKeys,
    ...(map.has("") ? [""] : []),
  ]

  return ordered.map((key) => {
    const bucket = map.get(key)!
    bucket.varend.sort((a, b) => {
      const openA = geslachtOf(a) ? 1 : 0
      const openB = geslachtOf(b) ? 1 : 0
      if (openA !== openB) return openA - openB
      return byDisplayName(a, b)
    })
    bucket.kantoor.sort(byDisplayName)
    bucket.buitenDienst.sort(byDisplayName)
    return bucket
  })
}

export function countGeslacht(members: any[]) {
  let mannen = 0
  let vrouwen = 0
  for (const member of members) {
    const geslacht = geslachtOf(member)
    if (geslacht === "man") mannen += 1
    else if (geslacht === "vrouw") vrouwen += 1
  }
  return {
    mannen,
    vrouwen,
    open: members.length - mannen - vrouwen,
    totaal: members.length,
  }
}

export function varendeAntwoord(input: {
  firma: string
  peildatumLabel: string
  mannen: number
  vrouwen: number
}): string {
  const total = input.mannen + input.vrouwen
  const mensen = total === 1 ? "1 varende werknemer" : `${total} varende werknemers`
  const man = input.mannen === 1 ? "1 man" : `${input.mannen} mannen`
  const vrouw = input.vrouwen === 1 ? "1 vrouw" : `${input.vrouwen} vrouwen`
  const zin = total === 0
    ? `Per ${input.peildatumLabel} heeft ${input.firma} geen varende werknemers in dienst.`
    : `Per ${input.peildatumLabel} telt ${input.firma} ${mensen}: ${man} en ${vrouw}.`
  return `Goedemiddag Rita,\n\n${zin}\n\nMet vriendelijke groet,`
}

export function missingCrewColumn(message: string): string | null {
  const postgrest = message.match(/Could not find the '([^']+)' column/i)
  if (postgrest) return postgrest[1]
  const postgres = message.match(/column "([^"]+)"/i)
  if (postgres) return postgres[1]
  return null
}
