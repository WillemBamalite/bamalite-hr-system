/**
 * Alleen de zichtbare functienaam.
 * Willem van der Bent en Jos Meijer blijven overal kapitein, ook in tellingen en filters.
 */
const WALKAPITEINS = ["willem van der bent", "jos meijer"]

function clean(value: unknown) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ")
}

function isCaptainPosition(position: string) {
  const value = clean(position)
  return value === "kapitein" || value === "schipper" || value === "walkapitein"
}

export function isWalkapitein(member: any) {
  const first = member?.first_name ?? member?.firstName
  const last = member?.last_name ?? member?.lastName
  const full = clean(member?.full_name ?? member?.fullName ?? member?.name) || clean(`${first || ""} ${last || ""}`)
  return WALKAPITEINS.includes(full)
}

export function positionLabel(member: any, position?: string) {
  const raw = String(position ?? member?.position ?? "").trim()
  if (!raw) return ""
  if (isCaptainPosition(raw) && isWalkapitein(member)) return "Walkapitein"
  return raw
}
