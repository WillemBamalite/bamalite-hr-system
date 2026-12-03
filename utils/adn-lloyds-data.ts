import { normalizeShipNameForParticulars } from "@/app/schepen/overzicht/ship-particulars-registry"

export type AdnMark = {
  cell: string
  label: string
  value: string
}

export type AdnHeating = {
  /** P primair, S secundair. */
  via: "P" | "S"
  overpressure: boolean
  /** S stoom, TO thermische olie, El elektrisch. */
  spirals?: "S" | "TO" | "El"
  /** D dek, VK voor kofferdam, VM voor machinekamer, G geen. */
  exchanger?: "D" | "VK" | "VM" | "G"
  /** B boven dek, O onder dek. */
  supply?: "B" | "O"
  sampling?: boolean
  detail: string
}

export type AdnLloydsAnswers = {
  lrNumber: string
  reliefKpa: string
  /** Leeg betekent: geen verbouwing, formulier krijgt n.v.t. */
  conversionYear: string
  heating: AdnHeating | null
  materials: AdnMark[]
  materialGaps: string[]
}

const STEEL: AdnMark = { cell: "B13", label: "Materiaal ladingtanks", value: "Scheepsbouwstaal" }
const GALV_CARGO: AdnMark = { cell: "D19", label: "Materiaal ladingleidingen", value: "Gegalvaniseerd" }
const GALV_VAPOUR: AdnMark = { cell: "E19", label: "Materiaal gasverzamelleiding", value: "Gegalvaniseerd" }
const HEMPEL_TANKS: AdnMark = { cell: "C35", label: "Coating ladingtanks", value: "Hempel Galvosil 15700" }
const HEMPEL_CARGO: AdnMark = { cell: "D35", label: "Coating ladingleidingen", value: "Hempel Galvosil 15700" }
const HEMPEL_VAPOUR: AdnMark = { cell: "E35", label: "Coating gasverzamelleiding", value: "Hempel Galvosil 15700" }

const FROM_2025 = "Overgenomen uit de questionnaire van 2025."
const STEEL_AND_GALV = [STEEL, GALV_CARGO, GALV_VAPOUR]
const STEEL_GALV_HEMPEL = [...STEEL_AND_GALV, HEMPEL_TANKS]

const HEATED_2025 = "Primair of secundair zoals nu opgegeven. Spiralen, plaats van de warmtewisselaar, toevoerleiding en monstername van de verwarming komen uit de questionnaire van 2025."

const ANSWERS: Record<string, AdnLloydsAnswers> = {
  apollo: row("9282182", "50", "", null, STEEL_GALV_HEMPEL),
  bacchus: row("8536184", "50", "", null, [HEMPEL_TANKS], [
    "Materiaal ladingtanks",
    "Materiaal ladingleidingen",
    "Materiaal gasverzamelleiding",
  ]),
  bellona: row("9455313", "50", "", null, STEEL_AND_GALV),
  caritas: row("9484156", "50", "", null, STEEL_GALV_HEMPEL),
  egalite: row("9280988", "50", "", null, STEEL_GALV_HEMPEL),
  fidelitas: row("8337887", "50", "", {
    via: "P",
    overpressure: true,
    spirals: "TO",
    exchanger: "G",
    supply: "B",
    sampling: true,
    detail: "Primair, met overdruk, thermische olie en geen warmtewisselaar. De oliesoort en de toevoerleiding boven dek komen uit 2025.",
  }, STEEL_GALV_HEMPEL),
  fraternite: row("9582881", "50", "", {
    via: "S",
    overpressure: true,
    detail: "Secundair, met overdruk en een warmtewisselaar. Soort spiralen, plaats van de wisselaar en de toevoerleiding zijn niet opgegeven.",
  }, [], [
    "Materiaal ladingtanks",
    "Coating ladingtanks",
    "Materiaal ladingleidingen",
    "Materiaal gasverzamelleiding",
  ]),
  jupiter: row("9921166", "50", "", {
    via: "P",
    overpressure: true,
    spirals: "S",
    exchanger: "D",
    supply: "B",
    sampling: true,
    detail: HEATED_2025,
  }, STEEL_AND_GALV),
  maike: row("8694170", "50", "", null, STEEL_AND_GALV),
  neptunus: row("9328261", "50", "", {
    via: "P",
    overpressure: true,
    spirals: "TO",
    exchanger: "D",
    supply: "B",
    sampling: true,
    detail: HEATED_2025,
  }, STEEL_AND_GALV),
  primera: row("8692809", "50", "", {
    via: "S",
    overpressure: true,
    spirals: "TO",
    exchanger: "D",
    supply: "B",
    sampling: true,
    detail: HEATED_2025,
  }, STEEL_AND_GALV),
  serenitas: row("8692847", "50", "2016", {
    via: "P",
    overpressure: true,
    spirals: "S",
    exchanger: "D",
    supply: "B",
    sampling: true,
    detail: HEATED_2025,
  }, STEEL_AND_GALV),
  voluntas: row("9205471", "50", "", null, [STEEL, HEMPEL_CARGO, HEMPEL_VAPOUR]),
}

function row(
  lrNumber: string,
  reliefKpa: string,
  conversionYear: string,
  heating: AdnHeating | null,
  materials: AdnMark[],
  materialGaps: string[] = []
): AdnLloydsAnswers {
  return { lrNumber, reliefKpa, conversionYear, heating, materials, materialGaps }
}

export const ADN_LLOYDS_SHIP_NAMES = [
  "Apollo",
  "Bacchus",
  "Bellona",
  "Caritas",
  "Egalite",
  "Fidelitas",
  "Fraternite",
  "Jupiter",
  "Maike",
  "Neptunus",
  "Primera",
  "Serenitas",
  "Voluntas",
]

export function lloydsAnswersFor(shipName: string): AdnLloydsAnswers | null {
  return ANSWERS[normalizeShipNameForParticulars(shipName)] || null
}
