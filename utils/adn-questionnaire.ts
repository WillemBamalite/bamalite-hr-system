import { getShipParticularsConfigByName } from "@/app/schepen/overzicht/ship-particulars-registry"
import { ADN_LLOYDS_SHIP_NAMES, lloydsAnswersFor, type AdnHeating } from "@/utils/adn-lloyds-data"
import { FIRMA_INVOICE_DETAILS, getFirmaInvoiceDetails, type FirmaInvoiceDetails } from "@/utils/firma-invoice-details"
import { getParticularFieldKey, type ShipParticularValueOverrides } from "@/utils/ship-particulars-overrides"

export const ADN_LANGUAGE_OPTIONS = ["NL/EN", "NL/DU", "NL/FR", "DU/EN"] as const
export type AdnLanguage = (typeof ADN_LANGUAGE_OPTIONS)[number]

export type AdnCellWrite = {
  sheet: "sheet1" | "sheet2" | "sheet3"
  cell: string
  value: string
  /** Keep an existing formula and only refresh the cached value. */
  keepFormula?: boolean
}

export type AdnAnswer = {
  label: string
  value: string
  detail?: string
}

export type AdnGap = {
  label: string
  detail?: string
}

export type AdnQuestionnaire = {
  shipName: string
  filled: AdnAnswer[]
  missing: AdnGap[]
  cells: AdnCellWrite[]
}

const SHIP_NAMES = ADN_LLOYDS_SHIP_NAMES

export function listAdnShipNames(): string[] {
  return SHIP_NAMES.filter((name) => getShipParticularsConfigByName(name))
}

function readFields(
  shipName: string,
  overrides: ShipParticularValueOverrides
): Record<string, string> {
  const config = getShipParticularsConfigByName(shipName)
  const fields: Record<string, string> = {}
  if (!config) return fields
  for (const section of config.sections) {
    for (const item of section.items || []) {
      const key = getParticularFieldKey(section.title, item.label)
      const override = overrides[key]
      fields[item.label] = String(override ?? item.value ?? "").trim()
    }
  }
  return fields
}

function blank(value: string | undefined): boolean {
  const v = String(value || "").trim()
  return !v || v === "-" || v === "—"
}

function yn(value: string | undefined): "J" | "N" | null {
  if (blank(value)) return null
  const v = String(value).trim().toLowerCase()
  if (v.startsWith("ja")) return "J"
  if (v.startsWith("nee")) return "N"
  return null
}

function adnLetter(value: string | undefined): "G" | "C" | "N" | null {
  const v = String(value || "").toLowerCase()
  if (v.includes("type g") || v.includes("gas")) return "G"
  if (v.includes("type c") || v.includes("chem")) return "C"
  if (v.includes("type n") || v.includes("normaal")) return "N"
  return null
}

function firstNumber(value: string | undefined): string | null {
  const match = String(value || "").match(/[1-4]/)
  return match ? match[0] : null
}

function explosionGroup(value: string | undefined): string | null {
  const match = String(value || "").toUpperCase().match(/IIB3|IIB2|IIB1|IIA|IIB|IIC/)
  return match ? match[0] : null
}

function temperatureClass(value: string | undefined): string | null {
  const match = String(value || "").toUpperCase().match(/T[1-6]/)
  return match ? match[0] : null
}

function tonnage(value: string | undefined): number | null {
  const match = String(value || "").replace(/\./g, "").match(/(\d+(?:,\d+)?)/)
  if (!match) return null
  const n = Number(match[1].replace(",", "."))
  return Number.isFinite(n) ? n : null
}

function densityFromClass(classNote: string): string | null {
  const match = classNote.match(/s\.?\s*g\.?\s*([0-9]+(?:[.,][0-9]+)?)/i)
  if (!match) return null
  return match[1].replace(",", ".")
}

function tankState(classNote: string): { value: "2" | "4" | null; detail: string } {
  if (blank(classNote)) return { value: null, detail: "Geen class-notatie." }
  const text = classNote.toLowerCase()
  if (text.includes("open")) {
    return { value: "4", detail: "Afgeleid: de class-notatie noemt een open tank." }
  }
  if (text.includes("closed") || text.includes("close")) {
    return { value: "2", detail: "Afgeleid: de class-notatie noemt een gesloten tank." }
  }
  const pressures = [...classNote.matchAll(/(?:p\.?\s*v\.?|dp)\s*[+=]?\s*([0-9]+(?:[.,][0-9]+)?)\s*kpa/gi)]
  if (pressures.length === 0) {
    return { value: null, detail: "De class-notatie noemt geen gesloten of open tank en geen ontwerpdruk." }
  }
  const kpa = Number(pressures[0][1].replace(",", "."))
  if (kpa >= 10 && kpa <= 50) {
    return {
      value: "2",
      detail: `Afgeleid: ontwerpdruk ${pressures[0][1]} kPa valt in toestand 2 (gesloten, 10 tot 50 kPa).`,
    }
  }
  return {
    value: null,
    detail: `Ontwerpdruk ${pressures[0][1]} kPa staat in de class-notatie. Dat valt buiten 10 tot 50 kPa, dus de toestand is niet automatisch gekozen.`,
  }
}

function sampling(value: string | undefined): { value: "G" | "DG" | "O" | null; detail: string } {
  if (blank(value)) return { value: null, detail: "Geen sampler in de scheepsgegevens." }
  const v = String(value).toLowerCase()
  if (v.startsWith("nee")) return { value: null, detail: "Er staat geen sampler. Het type (gesloten, deels of open) ontbreekt." }
  if (v.includes("deels")) return { value: "DG", detail: "Afgeleid uit de sampler-omschrijving." }
  if (v.includes("dopak") || v.includes("gesloten") || v.includes("closed")) {
    return { value: "G", detail: "Afgeleid: DOPAK of gesloten sampler telt als gesloten monstername." }
  }
  if (v.includes("open")) return { value: "O", detail: "Afgeleid uit de sampler-omschrijving." }
  return { value: null, detail: `Sampler staat als "${value}", zonder gesloten, deels of open.` }
}

function compactName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

function firmaForOwner(ownerName: string): FirmaInvoiceDetails | null {
  const compact = compactName(ownerName).replace("europashipping", "europeshipping")
  const direct = getFirmaInvoiceDetails(ownerName)
  if (direct) return direct
  const key = Object.keys(FIRMA_INVOICE_DETAILS).find((name) => compactName(name) === compact)
  return key ? FIRMA_INVOICE_DETAILS[key] : null
}

function ownerAddress(postalCity: string): { postcode: string; plaats: string } {
  const match = postalCity.match(/^([A-Z]{0,2}-?\d{4,5})\s+(.+)$/i)
  if (!match) return { postcode: "", plaats: postalCity }
  return { postcode: match[1], plaats: match[2] }
}

const SPIRAL_LABEL = { S: "stoom", TO: "thermische olie", El: "elektrisch" }
const EXCHANGER_LABEL = { D: "aan dek", VK: "voor de kofferdam", VM: "voor de machinekamer", G: "geen" }
const SUPPLY_LABEL = { B: "boven dek", O: "onder dek" }

function fillCargoHeating(
  heating: AdnHeating | null,
  add: (label: string, value: string, detail: string | undefined, sheet: AdnCellWrite["sheet"], cell: string) => void,
  gap: (label: string, detail?: string) => void
) {
  if (!heating) {
    add("Ladingverwarmingsmogelijkheid", "N", "Geen ladingverwarming.", "sheet2", "D48")
    add("Eigen verwarmingsketel", "N", "Geen ladingverwarming.", "sheet2", "D49")
    add("Verwarming via", "n.v.t.", "Geen eigen ketel.", "sheet2", "E50")
    add("Permanente overdruk 30 kPa", "n.v.t.", "Geen eigen ketel.", "sheet2", "J51")
    add("Monstername van de verwarming", "n.v.t.", "Geen eigen ketel.", "sheet2", "J52")
    add("Verwarmingsspiralen", "G", "Geen.", "sheet2", "D53")
    add("Positie warmtewisselaar", "G", "Geen.", "sheet2", "D54")
    add("Locatie toevoerleiding", "n.v.t.", "Geen ladingverwarming.", "sheet2", "D55")
    return
  }

  add("Ladingverwarmingsmogelijkheid", "J", undefined, "sheet2", "D48")
  add("Eigen verwarmingsketel", "J", heating.detail, "sheet2", "D49")
  add("Verwarming via", heating.via, heating.via === "P" ? "Primair." : "Secundair.", "sheet2", "E50")
  add("Permanente overdruk 30 kPa", heating.overpressure ? "J" : "N", undefined, "sheet2", "J51")
  if (heating.sampling == null) gap("Monstername van de verwarming")
  else add("Monstername van de verwarming", heating.sampling ? "J" : "N", undefined, "sheet2", "J52")
  if (!heating.spirals) gap("Soort verwarmingsspiralen", "Stoom, thermische olie of elektrisch is niet opgegeven.")
  else add("Verwarmingsspiralen", heating.spirals, SPIRAL_LABEL[heating.spirals], "sheet2", "D53")
  if (!heating.exchanger) gap("Positie warmtewisselaar", "Dek, kofferdam of machinekamer is niet opgegeven.")
  else add("Positie warmtewisselaar", heating.exchanger, EXCHANGER_LABEL[heating.exchanger], "sheet2", "D54")
  if (!heating.supply) gap("Locatie toevoerleiding", "Boven of onder dek is niet opgegeven.")
  else add("Locatie toevoerleiding", heating.supply, SUPPLY_LABEL[heating.supply], "sheet2", "D55")
}

export function buildAdnQuestionnaire(
  shipName: string,
  options: {
    languages: AdnLanguage
    today: Date
    overrides?: ShipParticularValueOverrides
  }
): AdnQuestionnaire | null {
  const lloyds = lloydsAnswersFor(shipName)
  const fields = readFields(shipName, options.overrides || {})
  if (!lloyds || Object.keys(fields).length === 0) return null

  const filled: AdnAnswer[] = []
  const missing: AdnGap[] = []
  const cells: AdnCellWrite[] = []

  const add = (label: string, value: string, detail: string | undefined, sheet: AdnCellWrite["sheet"], cell: string, keepFormula?: boolean) => {
    filled.push({ label, value, detail })
    cells.push({ sheet, cell, value, keepFormula })
  }
  const gap = (label: string, detail?: string) => missing.push({ label, detail })

  const name = fields["Scheepsnaam"] || shipName
  const ownerName = fields["Eigenaar"] || ""
  const firma = firmaForOwner(ownerName)
  const dd = String(options.today.getDate()).padStart(2, "0")
  const mm = String(options.today.getMonth() + 1).padStart(2, "0")
  const yyyy = String(options.today.getFullYear())

  if (firma) {
    const place = ownerAddress(firma.postalCity)
    add("Bedrijfsnaam", firma.name, "Factuurgegevens van de eigenaar.", "sheet1", "D8")
    add("Adres", firma.street, "Factuurgegevens van de eigenaar.", "sheet1", "D12")
    add("Plaats", place.plaats, "Factuurgegevens van de eigenaar.", "sheet1", "D13")
    add("Postcode", place.postcode, "Factuurgegevens van de eigenaar.", "sheet1", "D14")
    add("Land", "Luxemburg", "Vestiging Weiswampach.", "sheet1", "D15")
    add("E-mail", firma.email, "Factuurgegevens van de eigenaar.", "sheet1", "D17")
    add("Telefoon", firma.phone, "Factuurgegevens van de eigenaar.", "sheet1", "D18")
  } else if (ownerName) {
    add("Bedrijfsnaam", ownerName, "Eigenaar op het schip, zonder factuurgegevens.", "sheet1", "D8")
    gap("Adres, plaats, postcode, land, e-mail en telefoon van de eigenaar", "Geen factuurgegevens voor deze eigenaar.")
  } else {
    gap("Gegevens eigenaar")
  }
  add("Contactpersoon", "Willem Van der Bent", undefined, "sheet1", "D9")
  add("Afdeling", "operations", undefined, "sheet1", "D10")

  const [firstLanguage, secondLanguage] = options.languages.split("/")
  add("Invuldatum", `${dd}-${mm}-${yyyy}`, undefined, "sheet2", "D3")
  filled.push({
    label: "Talen van de lijst",
    value: options.languages,
    detail: "Zelf gekozen. Standaard NL/EN. De twee talen komen in de twee invulvakken.",
  })
  cells.push({ sheet: "sheet2", cell: "D5", value: firstLanguage })
  if (secondLanguage) cells.push({ sheet: "sheet2", cell: "E5", value: secondLanguage })
  add("Naam", name, undefined, "sheet2", "D10")
  add("Naam op het materiaalblad", name, "Volgt de naam via de formule op blad 3.", "sheet3", "B7", true)

  const eni = String(fields["ENI nummer"] || "").replace(/\D/g, "")
  if (eni) add("Officieel scheepsnummer", eni, "ENI-nummer.", "sheet2", "D12")
  else gap("Officieel scheepsnummer", "Geen ENI-nummer.")

  const year = String(fields["Bouwjaar"] || "").match(/\d{4}/)
  if (year) add("Bouwjaar", year[0], undefined, "sheet2", "D13")
  else gap("Bouwjaar")

  const letter = adnLetter(fields["ADN type"])
  if (letter) add("Tankschip type", letter, fields["ADN type"], "sheet2", "D22")
  else gap("Tankschip type", "ADN-type ontbreekt of is niet G, C of N.")

  const tankType = firstNumber(fields["Constructie cargotanks"])
  if (tankType) add("Ladingtanktype", tankType, fields["Constructie cargotanks"], "sheet2", "D23")
  else gap("Ladingtanktype", "Constructie cargotanks ontbreekt.")

  const state = tankState(fields["Class-notaties"] || "")
  if (state.value) add("Ladingtanktoestand", state.value, state.detail, "sheet2", "D24")
  else gap("Ladingtanktoestand", state.detail)

  const temp = temperatureClass(fields["Temperatuurklasse"])
  if (temp) add("Temperatuurklasse", temp, undefined, "sheet2", "D18")
  else gap("Temperatuurklasse")

  const ex = explosionGroup(fields["Explosiegroep"])
  if (ex) add("Explosiegroep", ex, fields["Explosiegroep"], "sheet2", "D19")
  else gap("Explosiegroep")

  const pump = yn(fields["Pompkamer aanwezig"])
  if (pump) add("Pompkamer onder dek", pump, fields["Pompkamer aanwezig"], "sheet2", "D17")
  else gap("Pompkamer onder dek")

  const spray = yn(fields["Waterspray systeem"])
  if (spray) add("Watersproei-installatie", spray, undefined, "sheet2", "D27")
  else gap("Watersproei-installatie")

  const alarm40 = yn(fields["Drukalarm 40 kPa"])
  if (alarm40) add("40 kPa drukalarm", alarm40, undefined, "sheet2", "D30")
  else gap("40 kPa drukalarm")

  const vapour = yn(fields["Vapour recovery verwarmd"])
  if (vapour) {
    add("Verwarmde gasverzamelleiding", vapour, undefined, "sheet2", "D35")
    if (vapour === "N") {
      add("Vlamkerende inrichting verwarmd", "N", "De gasverzamelleiding is niet verwarmd.", "sheet2", "E36")
      add("Onderdrukventiel verwarmd", "N", "De gasverzamelleiding is niet verwarmd.", "sheet2", "E37")
      add("Snelafblaasventiel verwarmd", "N", "De gasverzamelleiding is niet verwarmd.", "sheet2", "E38")
      add("Detonatiebeveiliging verwarmd", "N", "De gasverzamelleiding is niet verwarmd.", "sheet2", "E39")
    } else {
      gap("Welke onderdelen van de gasverzamelleiding verwarmd zijn", "Vlamkerend, onderdruk, snelafblaas en detonatie staan niet apart in de gegevens.")
    }
  } else {
    gap("Verwarmde gasverzamelleiding")
  }

  const sample = sampling(fields["Sampler aansluiting"])
  if (sample.value) add("Monstername", sample.value, sample.detail, "sheet2", "D40")
  else gap("Monstername", sample.detail)

  const tons = tonnage(fields["Maximum tonnage"])
  if (tons != null) {
    add("Bunkerschip laadvermogen onder 300 ton", tons < 300 ? "J" : "N", `Maximum tonnage ${fields["Maximum tonnage"]}.`, "sheet2", "D15")
  } else {
    gap("Bunkerschip laadvermogen onder 300 ton", "Maximum tonnage ontbreekt.")
  }

  const density = densityFromClass(fields["Class-notaties"] || "")
  if (density) add("Max. ontwerp dichtheid", density, "Afgeleid uit de SG in de class-notatie.", "sheet2", "D41")
  else gap("Max. ontwerp dichtheid", "Geen SG in de class-notatie.")

  if (letter && letter !== "G") {
    add("Snelafsluiter naar de wal", "N", "Alleen voor gastankers. Dit schip is geen type G.", "sheet2", "D29")
    add("Vloeistoffen toegestaan", "N", "Alleen voor gastankers. Dit schip is geen type G.", "sheet2", "D31")
    add("Koelinstallatie", "N", "Alleen voor gastankers. Dit schip is geen type G.", "sheet2", "D43")
  } else if (letter === "G") {
    gap("Snelafsluiter naar de wal")
    gap("Vloeistoffen toegestaan")
    gap("Koelinstallatie")
  }

  gap("Bouwwerf romp en bouwnummer", "Staat niet bij de scheepsgegevens.")
  gap("Afbouwwerf en bouwnummer", "Staat niet bij de scheepsgegevens.")
  add("LR-nummer", lloyds.lrNumber, "Lloyd’s-nummer van dit schip.", "sheet2", "D11")
  add("LR-nummer op het materiaalblad", lloyds.lrNumber, "Volgt het LR-nummer via de formule op blad 3.", "sheet3", "D7", true)
  gap("MAST-nummer", "Het LR-nummer staat in het formulier. Het MAST-nummer is niet opgegeven.")
  add(
    "Jaar van verbouwing",
    lloyds.conversionYear || "n.v.t.",
    lloyds.conversionYear ? undefined : "Geen verbouwing.",
    "sheet2",
    "D14"
  )
  add("Inert gas", "G", "Geen. Code G op het formulier.", "sheet2", "D28")
  add("Drukmeting per tank", "J", undefined, "sheet2", "D32")
  add("Drukalarmering per tank", "J", undefined, "sheet2", "D33")
  add("Sproeipreventie", "J", undefined, "sheet2", "D34")
  add("Vlamkerende inrichtingen in de gasverzamelleiding", "J", undefined, "sheet2", "D45")
  add("Insteldruk snelafblaasventiel", lloyds.reliefKpa, "kPa.", "sheet2", "D42")
  fillCargoHeating(lloyds.heating, add, gap)
  add("Bunkergiek", "N", "Geen bunkergiek.", "sheet2", "D57")
  add("Schuifafsluiters in laad-, los- of gasverzamelleiding", "N", "Geen schuifafsluiters.", "sheet2", "J58")
  add("Brilflenzen in laad-, los- of gasverzamelleiding", "N", "Geen brilflenzen.", "sheet2", "J59")
  for (const mark of lloyds.materials) {
    filled.push({ label: mark.label, value: mark.value, detail: "Kruis op het materiaalblad." })
    cells.push({ sheet: "sheet3", cell: mark.cell, value: "X" })
  }
  for (const label of lloyds.materialGaps) gap(label)

  return { shipName: name, filled, missing, cells }
}
