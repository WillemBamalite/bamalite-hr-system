"use client"

import { useMemo, useState } from "react"
import { AlertCircle, CheckCircle2, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  ADN_LANGUAGE_OPTIONS,
  buildAdnQuestionnaire,
  listAdnShipNames,
  type AdnLanguage,
} from "@/utils/adn-questionnaire"
import { fillAdnQuestionnaireWorkbook } from "@/utils/fill-adn-questionnaire-xlsx"
import { loadLocalParticularOverrides } from "@/utils/ship-particulars-overrides"
import { normalizeShipNameForParticulars } from "@/app/schepen/overzicht/ship-particulars-registry"

type ShipOption = { id: string; name?: string }

export function AdnStoffenlijsten({
  ships,
  loading,
}: {
  ships: ShipOption[]
  loading: boolean
}) {
  const [search, setSearch] = useState("")
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [languages, setLanguages] = useState<AdnLanguage>("NL/EN")
  const [downloading, setDownloading] = useState(false)
  const knownNames = useMemo(
    () => new Set(listAdnShipNames().map((name) => normalizeShipNameForParticulars(name))),
    []
  )
  const q = normalizeShipNameForParticulars(search)
  const list = [...ships]
    .filter((ship) => knownNames.has(normalizeShipNameForParticulars(String(ship.name || ""))))
    .filter((ship) => !q || normalizeShipNameForParticulars(String(ship.name || "")).includes(q))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "nl"))

  const questionnaire = useMemo(() => {
    if (!selectedName) return null
    return buildAdnQuestionnaire(selectedName, {
      languages,
      today: new Date(),
      overrides: loadLocalParticularOverrides(selectedName),
    })
  }, [selectedName, languages])

  const sharedGaps = useMemo(() => {
    const counts = new Map<string, number>()
    const names = listAdnShipNames()
    for (const name of names) {
      const result = buildAdnQuestionnaire(name, { languages: "NL/EN", today: new Date() })
      for (const gap of result?.missing || []) counts.set(gap.label, (counts.get(gap.label) || 0) + 1)
    }
    return [...counts.entries()]
      .filter(([, count]) => count === names.length)
      .map(([label]) => label)
  }, [])

  async function download() {
    if (!questionnaire) return
    setDownloading(true)
    try {
      const response = await fetch("/adn/Questionnaire_2027.xlsx")
      if (!response.ok) throw new Error("Template laden mislukt")
      const bytes = await fillAdnQuestionnaireWorkbook(await response.arrayBuffer(), questionnaire.cells)
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `Questionnaire_2027_${questionnaire.shipName}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-2">
        <h2 className="font-semibold text-amber-950">Nog niet in de scheepsgegevens</h2>
        <p className="text-sm text-amber-950">
          Dit geldt voor elk schip. Zonder deze antwoorden maakt Lloyd’s geen volledige stoffenlijst.
          Vul ze in het gedownloade formulier aan, of zet ze later bij het schip.
        </p>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-1">
          {sharedGaps.map((label) => (
            <li key={label} className="text-sm text-amber-950 flex gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900 mb-1">Schip</h2>
          <p className="text-sm text-gray-600 mb-3">
            Alleen schepen met Lloyd’s Register als klassebureau. Pluto, Libertas, Linde en Harmonie vallen hier buiten.
          </p>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Zoek een schip"
            className="mb-3"
          />
          <label className="block text-sm text-gray-600 mb-3">
            Talen op de lijst
            <select
              value={languages}
              onChange={(event) => setLanguages(event.target.value as AdnLanguage)}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            >
              {ADN_LANGUAGE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          {loading ? (
            <p className="text-sm text-gray-500">Schepen laden...</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-1">
              {list.map((ship) => {
                const name = String(ship.name || "")
                const active = name === selectedName
                return (
                  <button
                    key={ship.id}
                    type="button"
                    onClick={() => setSelectedName(name)}
                    className={`w-full text-left rounded px-2 py-1.5 text-sm ${
                      active ? "bg-blue-100 text-blue-900" : "hover:bg-gray-50"
                    }`}
                  >
                    {name}
                  </button>
                )
              })}
              {list.length === 0 && <p className="text-sm text-gray-500">Geen schip gevonden.</p>}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-gray-200 bg-white p-4 space-y-4">
          {!questionnaire ? (
            <p className="text-sm text-gray-600">Kies een schip. Het formulier wordt ingevuld met de gegevens die er al zijn.</p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-gray-900">{questionnaire.shipName}</h2>
                <Button type="button" size="sm" onClick={download} disabled={downloading}>
                  <Download className="w-4 h-4 mr-2" />
                  {downloading ? "Bezig..." : "Download questionnaire"}
                </Button>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">Ingevuld</h3>
                <ul className="space-y-1 max-h-64 overflow-y-auto">
                  {questionnaire.filled.map((field) => (
                    <li key={field.label} className="flex items-start gap-2 text-sm">
                      <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                      <span>
                        <span className="text-gray-500">{field.label}: </span>
                        {field.value}
                        {field.detail && <span className="block text-xs text-gray-500">{field.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">Ontbreekt bij dit schip</h3>
                <ul className="space-y-1 max-h-64 overflow-y-auto">
                  {questionnaire.missing.map((field) => (
                    <li key={field.label} className="flex items-start gap-2 text-sm">
                      <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                      <span>
                        {field.label}
                        {field.detail && <span className="block text-xs text-gray-500">{field.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
