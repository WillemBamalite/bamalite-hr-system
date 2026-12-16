"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { supabase } from "@/lib/supabase"
import { positionLabel } from "@/utils/position-label"
import {
  buildFirmBuckets,
  buitenDienstReden,
  countGeslacht,
  crewDisplayName,
  geslachtOf,
  missingCrewColumn,
  peildatumDate,
  peildatumLabel,
  varendeAntwoord,
  type Geslacht,
} from "@/utils/varende-opgave"

const SCHEMA_HINT =
  "Man/vrouw en het kantoor-vinkje kunnen nog niet worden opgeslagen. Voer eenmalig scripts/add-geslacht-en-kantoor.sql uit in de Supabase SQL-editor, en ververs daarna deze pagina."

type Override = {
  geslacht?: string | null
  is_kantoor?: boolean
}

export function VarendeOpgavePanel({ crew }: { crew: any[] }) {
  const thisYear = new Date().getFullYear()
  const yearOptions = [thisYear - 1, thisYear, thisYear + 1]
  const [year, setYear] = useState(thisYear)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, Override>>({})
  const [savingId, setSavingId] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const peildatum = peildatumDate(year)
  const datumLabel = peildatumLabel(year)

  const members = useMemo(
    () => (crew || []).map((member) => (overrides[member.id] ? { ...member, ...overrides[member.id] } : member)),
    [crew, overrides]
  )
  const buckets = useMemo(() => buildFirmBuckets(members, peildatum), [members, peildatum])
  const totals = countGeslacht(buckets.flatMap((bucket) => bucket.varend))

  useEffect(() => {
    let cancelled = false
    supabase
      .from("crew")
      .select("geslacht, is_kantoor")
      .limit(1)
      .then(({ error }: { error: { message?: string } | null }) => {
        if (cancelled || !error) return
        const column = missingCrewColumn([error.message, (error as { details?: string }).details, (error as { hint?: string }).hint].filter(Boolean).join(" "))
        if (column === "geslacht" || column === "is_kantoor") setSaveError(SCHEMA_HINT)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function patchMember(member: any, updates: Override) {
    const id = String(member.id)
    setSavingId(id)
    setSaveError(null)
    try {
      const { error } = await supabase.from("crew").update(updates).eq("id", id).select("id").single()
      if (error) {
        const message = [error.message, error.details, error.hint].filter(Boolean).join(" ") || "Opslaan mislukt"
        const column = missingCrewColumn(message)
        if (column === "geslacht" || column === "is_kantoor") setSaveError(SCHEMA_HINT)
        else setSaveError(message)
        return
      }
      setOverrides((prev) => ({ ...prev, [id]: { ...prev[id], ...updates } }))
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Opslaan mislukt")
    } finally {
      setSavingId(null)
    }
  }

  async function copyReply(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement("textarea")
      area.value = text
      document.body.appendChild(area)
      area.select()
      document.execCommand("copy")
      document.body.removeChild(area)
    }
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2000)
  }

  return (
    <>
      <Button type="button" variant="outline" className="shrink-0 bg-white" onClick={() => setDialogOpen(true)}>
        Jaaropgave
      </Button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-col gap-3 pr-8 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <DialogTitle>Jaaropgave varende werknemers</DialogTitle>
              <DialogDescription>
                Voor Rita, per firma, op {datumLabel}. Kantoor vink je uit. Man of vrouw vul je in de lijst in.
              </DialogDescription>
            </div>
            <Select value={String(year)} onValueChange={(value) => setYear(Number(value))}>
              <SelectTrigger className="w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((option) => (
                  <SelectItem key={option} value={String(option)}>{option}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </DialogHeader>
        <div className="space-y-4">

        {saveError && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {saveError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="py-2 pr-3 font-medium">Firma</th>
                <th className="py-2 px-3 font-medium text-right">Mannen</th>
                <th className="py-2 px-3 font-medium text-right">Vrouwen</th>
                <th className="py-2 px-3 font-medium text-right">Nog in te vullen</th>
                <th className="py-2 px-3 font-medium text-right">Totaal</th>
                <th className="py-2 pl-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {buckets.map((bucket) => {
                const counts = countGeslacht(bucket.varend)
                const open = openKey === bucket.key
                const mail = varendeAntwoord({
                  firma: bucket.label,
                  peildatumLabel: datumLabel,
                  mannen: counts.mannen,
                  vrouwen: counts.vrouwen,
                })
                return (
                  <FirmRows
                    key={bucket.key || "geen-firma"}
                    bucket={bucket}
                    counts={counts}
                    open={open}
                    datumLabel={datumLabel}
                    mail={mail}
                    copied={copiedKey === bucket.key}
                    savingId={savingId}
                    peildatum={peildatum}
                    onToggle={() => setOpenKey(open ? null : bucket.key)}
                    onCopy={() => copyReply(bucket.key, mail)}
                    onPatch={patchMember}
                  />
                )
              })}
              <tr className="border-t font-semibold text-gray-900">
                <td className="py-2 pr-3">Totaal</td>
                <td className="py-2 px-3 text-right tabular-nums">{totals.mannen}</td>
                <td className="py-2 px-3 text-right tabular-nums">{totals.vrouwen}</td>
                <td className="py-2 px-3 text-right tabular-nums">{totals.open}</td>
                <td className="py-2 px-3 text-right tabular-nums">{totals.totaal}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        </div>
      </DialogContent>
      </Dialog>
    </>
  )
}

function FirmRows({
  bucket,
  counts,
  open,
  datumLabel,
  mail,
  copied,
  savingId,
  peildatum,
  onToggle,
  onCopy,
  onPatch,
}: {
  bucket: ReturnType<typeof buildFirmBuckets>[number]
  counts: ReturnType<typeof countGeslacht>
  open: boolean
  datumLabel: string
  mail: string
  copied: boolean
  savingId: string | null
  peildatum: Date
  onToggle: () => void
  onCopy: () => void
  onPatch: (member: any, updates: Override) => void
}) {
  const ready = counts.open === 0
  return (
    <>
      <tr className="border-b border-gray-100 align-middle">
        <td className="py-2 pr-3">
          <div className="font-medium text-gray-900">{bucket.label}</div>
          {bucket.kantoor.length > 0 && (
            <div className="text-xs text-gray-500">{bucket.kantoor.length} kantoor uitgevinkt</div>
          )}
        </td>
        <td className="py-2 px-3 text-right tabular-nums">{counts.mannen}</td>
        <td className="py-2 px-3 text-right tabular-nums">{counts.vrouwen}</td>
        <td className={`py-2 px-3 text-right tabular-nums ${counts.open > 0 ? "text-amber-700 font-medium" : ""}`}>
          {counts.open}
        </td>
        <td className="py-2 px-3 text-right tabular-nums">{counts.totaal}</td>
        <td className="py-2 pl-3">
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onToggle}>
              {open ? "Sluiten" : "Namen"}
            </Button>
            <Button type="button" size="sm" onClick={onCopy} disabled={!ready}>
              {copied ? "Gekopieerd" : "Kopieer antwoord"}
            </Button>
          </div>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-gray-100">
          <td colSpan={6} className="pb-4">
            <div className="rounded-md bg-gray-50 border border-gray-200 p-3 space-y-3">
              {!ready && (
                <p className="text-sm text-amber-800">
                  Nog {counts.open} {counts.open === 1 ? "persoon" : "personen"} zonder man of vrouw.
                  Die staan bovenaan. Het antwoord kan pas gekopieerd worden als iedereen is ingevuld.
                </p>
              )}
              <ul className="max-h-80 overflow-y-auto overflow-x-hidden divide-y divide-gray-200">
                {bucket.varend.map((member) => (
                  <PersonRow
                    key={member.id}
                    member={member}
                    saving={savingId === String(member.id)}
                    onPatch={onPatch}
                  />
                ))}
                {bucket.varend.length === 0 && (
                  <li className="py-2 text-sm text-gray-500">Geen varende werknemers op {datumLabel}.</li>
                )}
              </ul>

              {bucket.kantoor.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-500 mb-1">Kantoor, telt niet mee</p>
                  <ul className="divide-y divide-gray-200">
                    {bucket.kantoor.map((member) => (
                      <li key={member.id} className="flex items-center justify-between gap-3 py-2">
                        <NameAndRole member={member} />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingId === String(member.id)}
                          onClick={() => onPatch(member, { is_kantoor: false })}
                        >
                          Toch meetellen
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {bucket.buitenDienst.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-500 mb-1">Niet in dienst op {datumLabel}</p>
                  <ul className="divide-y divide-gray-200">
                    {bucket.buitenDienst.map((member) => (
                      <li key={member.id} className="flex items-center justify-between gap-3 py-2 text-gray-500">
                        <NameAndRole member={member} />
                        <span className="text-xs">{buitenDienstReden(member, peildatum)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {ready && (
                <pre className="whitespace-pre-wrap text-sm text-gray-800 bg-white border border-gray-200 rounded-md p-3 font-sans">
                  {mail}
                </pre>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function PersonRow({
  member,
  saving,
  onPatch,
}: {
  member: any
  saving: boolean
  onPatch: (member: any, updates: Override) => void
}) {
  const geslacht = geslachtOf(member)
  const setGeslacht = (value: Geslacht) => {
    if (geslacht === value || saving) return
    onPatch(member, { geslacht: value })
  }
  return (
    <li className={`flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between ${geslacht ? "" : "bg-amber-50 px-2 rounded"}`}>
      <NameAndRole member={member} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={geslacht === "man" ? "default" : "outline"} disabled={saving} onClick={() => setGeslacht("man")}>
          Man
        </Button>
        <Button type="button" size="sm" variant={geslacht === "vrouw" ? "default" : "outline"} disabled={saving} onClick={() => setGeslacht("vrouw")}>
          Vrouw
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => onPatch(member, { is_kantoor: true })}>
          Kantoor
        </Button>
      </div>
    </li>
  )
}

function NameAndRole({ member }: { member: any }) {
  return (
    <div className="min-w-0">
      <Link href={`/bemanning/${member.id}`} className="font-medium text-gray-900 hover:underline">
        {crewDisplayName(member)}
      </Link>
      <div className="text-xs text-gray-500">{positionLabel(member)}</div>
    </div>
  )
}
