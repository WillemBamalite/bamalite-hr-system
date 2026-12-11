import { isAflosserCrewMember } from "@/utils/overwerker-availability"
import { positionLabel } from "@/utils/position-label"

export type StaffingRole =
  | "schipper"
  | "tweede_kapitein"
  | "stuurman"
  | "volmatroos"
  | "matroos"
  | "lichtmatroos"
  | "deksman"

const ROLE_LABEL: Record<StaffingRole, string> = {
  schipper: "Schipper",
  tweede_kapitein: "2e Kapitein",
  stuurman: "Stuurman",
  volmatroos: "Volmatroos",
  matroos: "Matroos",
  lichtmatroos: "Lichtmatroos",
  deksman: "Deksman",
}

const OPEN_TRIP_STATUSES = new Set(["gepland", "ingedeeld", "actief"])

export type StaffingTrip = {
  id?: string
  aflosser_id?: string | null
  ship_id?: string | null
  status?: string | null
  start_date?: string | null
  end_date?: string | null
  start_datum?: string | null
  eind_datum?: string | null
}

function toDateOnly(value?: string | null): string | null {
  if (!value) return null
  const s = String(value).trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`
  return s.length >= 10 ? s.slice(0, 10) : null
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function normalizeRole(position: string): StaffingRole | null {
  const p = String(position || "").trim().toLowerCase()
  if (!p) return null
  if (p === "schipper" || p === "kapitein" || p === "walkapitein") return "schipper"
  if (p === "2e kapitein" || p === "2e-kapitein" || p === "2e_kapitein") return "tweede_kapitein"
  if (p === "stuurman") return "stuurman"
  if (p === "vol matroos" || p === "volmatroos") return "volmatroos"
  if (p === "matroos") return "matroos"
  if (p === "lichtmatroos" || p === "licht matroos") return "lichtmatroos"
  if (p === "deksman") return "deksman"
  return null
}

function diplomaText(member: any): string {
  const pool: string[] = []
  if (Array.isArray(member?.diplomas)) pool.push(...member.diplomas.map((d: any) => String(d || "")))
  if (typeof member?.vaarbewijs === "string") pool.push(member.vaarbewijs)
  if (Array.isArray(member?.vaarbewijzen)) pool.push(...member.vaarbewijzen.map((d: any) => String(d || "")))
  return pool.join(" ").toLowerCase()
}

/** Zelfde regel als de bestaande norm-check: stuurman met vaarbewijs/patent telt als schipper. */
function hasCaptainEquivalentDiploma(member: any): boolean {
  const normalized = diplomaText(member)
  return (
    normalized.includes("vaarbewijs") ||
    normalized.includes("groot vaarbewijs") ||
    normalized.includes("elbe patent") ||
    normalized.includes("elbepatent")
  )
}

/** Patent of groot vaarbewijs: aflosser kan als schipper meetellen als er geen functie is gekozen. */
function hasSkipperPatent(member: any): boolean {
  const normalized = diplomaText(member)
  return (
    normalized.includes("rijnpatent") ||
    normalized.includes("elbepatent") ||
    normalized.includes("elbe patent") ||
    normalized.includes("donaupatent") ||
    normalized.includes("groot vaarbewijs")
  )
}

function roleFromPoolFunctie(member: any): StaffingRole | null {
  const pool = String(member?.aflosser_pool_functie || "").trim().toLowerCase()
  if (pool === "kapitein") return "schipper"
  if (pool === "stuurman") return hasCaptainEquivalentDiploma(member) ? "schipper" : "stuurman"
  if (pool === "matroos") return "matroos"
  return null
}

/**
 * Functie voor de bemanningsnorm.
 * Aflossers hebben positie "Aflosser": eerst de gekozen pool-functie, anders een patent als schipper,
 * anders matroos (vult een dekplek, geen stuurman of schipper).
 */
export function getStaffingRole(member: any): StaffingRole | null {
  const baseRole = normalizeRole(member?.position || "")
  if (baseRole) {
    if (baseRole === "stuurman" && hasCaptainEquivalentDiploma(member)) return "schipper"
    return baseRole
  }
  if (!isAflosserCrewMember(member)) return null
  const fromPool = roleFromPoolFunctie(member)
  if (fromPool) return fromPool
  if (hasSkipperPatent(member)) return "schipper"
  return "matroos"
}

export function staffingMemberPositionLabel(member: any): string {
  if (isAflosserCrewMember(member)) {
    const role = getStaffingRole(member)
    return role ? `Aflosser (${ROLE_LABEL[role]})` : "Aflosser"
  }
  return positionLabel(member) || "Onbekend"
}

function tripStart(trip: StaffingTrip): string | null {
  return toDateOnly(trip.start_datum || trip.start_date)
}

function tripEnd(trip: StaffingTrip): string | null {
  return toDateOnly(trip.eind_datum || trip.end_date)
}

function isOpenPlacementTrip(trip: StaffingTrip): boolean {
  if (!trip?.aflosser_id || !trip?.ship_id) return false
  const status = String(trip.status || "").toLowerCase()
  return OPEN_TRIP_STATUSES.has(status)
}

/** Reis dekt deze kalenderdag (startdag t/m einddag, zonder einddatum = doorlopend). */
export function tripCoversDate(trip: StaffingTrip, date: Date): boolean {
  if (!isOpenPlacementTrip(trip)) return false
  const day = toLocalYmd(date)
  const start = tripStart(trip)
  if (!start || start > day) return false
  const end = tripEnd(trip)
  if (end && end < day) return false
  return true
}

/**
 * Schip van de overwerk- of aflosreis die op deze datum loopt.
 * Vast schip van een overwerker blijft ship_id; de reis bepaalt waar hij die dag meetelt.
 */
export function placementShipIdOnDate(
  memberId: string,
  date: Date,
  trips: StaffingTrip[] | null | undefined
): string | null {
  const matches = (trips || []).filter(
    (trip) => String(trip.aflosser_id) === String(memberId) && tripCoversDate(trip, date)
  )
  if (matches.length === 0) return null
  matches.sort((a, b) => (tripStart(b) || "").localeCompare(tripStart(a) || ""))
  return String(matches[0].ship_id)
}

function hasOpenPlacementTrip(memberId: string, trips: StaffingTrip[] | null | undefined): boolean {
  return (trips || []).some(
    (trip) => String(trip.aflosser_id) === String(memberId) && isOpenPlacementTrip(trip)
  )
}

/**
 * Telt mee op dit schip op deze datum.
 * Een lopende reis gaat vóór het regime: mee op het reisschip, niet op het vaste schip.
 * Aflossers tellen alleen via een reis (regime "Altijd" zou ze anders aan het schip plakken).
 */
export function isPresentOnShipForStaffing(
  member: { id?: string; ship_id?: string | null; status?: string | null; position?: string | null; is_aflosser?: boolean | null },
  shipId: string,
  date: Date,
  trips: StaffingTrip[] | null | undefined,
  regimeOnBoard: boolean
): boolean {
  if (!member?.id) return false
  const placedShipId = placementShipIdOnDate(member.id, date, trips)
  if (placedShipId) return placedShipId === String(shipId)

  if (isAflosserCrewMember(member)) {
    if (String(member.ship_id || "") !== String(shipId)) return false
    if (String(member.status || "").toLowerCase() !== "aan-boord") return false
    if (hasOpenPlacementTrip(member.id, trips)) return false
    return true
  }

  if (String(member.ship_id || "") !== String(shipId)) return false
  return regimeOnBoard
}
