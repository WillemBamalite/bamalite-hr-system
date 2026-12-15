"use client"


import { getNationalityFlag } from "@/utils/nationality-display"
import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { 
  ClockIcon as UserClock, 
  CheckCircle, 
  Ship, 
  Plus, 
  Archive,
  FileText,
  Download,
  UserX,
  Trash2,
  Mail
} from "lucide-react"
import { PDFDocument, StandardFonts } from "pdf-lib"
import { useSupabaseData } from "@/hooks/use-supabase-data"
import { supabase } from "@/lib/supabase"
import { authenticatedFetch } from "@/lib/authenticated-fetch"
import {
  computeMemberStandBackTotals,
  consolidateIngehaaldHistoryForDisplay,
  formatStandBackSaldo,
  formatStandBackSaldoHint,
  formatHistoryNoteLabel,
  formatHistoryPeriodLabel,
  getRecordOutstandingDays,
  getRecordReturnedDays,
  isPayoutHistoryEntry,
  isSalaryDeductionHistoryEntry,
  isReturnedHistoryEntry,
  isTegoedHistoryEntry,
  isTegoedStandBackRecord,
  OVERWERK_TEGOED_REASON,
  sumCreditDaysFromHistory,
  sumReturnedDaysFromHistory,
} from "@/utils/stand-back-balance"
import { adjustSalaryMindagenDeduction, adjustSalaryOvertimeDays } from "@/utils/overwerk-settlement"
import { calculateMindagenDeductionAmount, calculateOverwerkAmount, getOverwerkDayRateEur } from "@/utils/overwerk-pay-rates"

function isOutOfServiceStatus(status: unknown) {
  const value = String(status || "").trim().toLowerCase()
  return value === "uit-dienst" || value === "uit dienst"
}

function groupIsOutOfService(group: any) {
  if (isOutOfServiceStatus(group?.crewMember?.status)) return true
  return (group?.records || []).some((record: any) => String(record?.description || "").includes("[UIT DIENST"))
}

function reconcileRecordFieldsFromHistory(record: any) {
  if (isTegoedStandBackRecord(record)) {
    const credit = sumCreditDaysFromHistory(record)
    return {
      ...record,
      standBackDaysCompleted: 0,
      standBackDaysRemaining: credit > 0 ? -credit : 0,
    }
  }
  const required = Number(record.standBackDaysRequired ?? 0)
  const returned = sumReturnedDaysFromHistory(record)
  return {
    ...record,
    standBackDaysCompleted: returned,
    standBackDaysRemaining: Math.max(0, required - returned),
  }
}

export function StandBackManagement() {
  const [selectedRecord, setSelectedRecord] = useState<any>(null)
  const [isAddDaysOpen, setIsAddDaysOpen] = useState(false)
  const [isNewRecordOpen, setIsNewRecordOpen] = useState(false)
  const [isCreatingRecord, setIsCreatingRecord] = useState(false)
  const [isArchiveOpen, setIsArchiveOpen] = useState(false)
  const [daysToAdd, setDaysToAdd] = useState("")
  const [note, setNote] = useState("")
  const [returnedStartDate, setReturnedStartDate] = useState("")
  const [returnedEndDate, setReturnedEndDate] = useState("")
  const [expandedDetailByMember, setExpandedDetailByMember] = useState<
    Record<string, "open" | "ingehaald" | null>
  >({})
  const [deletingHistoryKey, setDeletingHistoryKey] = useState<string | null>(null)
  const [payoutTarget, setPayoutTarget] = useState<any>(null)
  const [payoutDaysInput, setPayoutDaysInput] = useState("")
  const [payoutSaving, setPayoutSaving] = useState(false)
  const [payoutBaseSalary, setPayoutBaseSalary] = useState(0)
  const [deductTarget, setDeductTarget] = useState<any>(null)
  const [deductDaysInput, setDeductDaysInput] = useState("")
  const [deductSaving, setDeductSaving] = useState(false)
  const [deductBaseSalary, setDeductBaseSalary] = useState(0)
  const [mindagenMailOpen, setMindagenMailOpen] = useState(false)
  const [mindagenSelected, setMindagenSelected] = useState<string[]>([])
  const [mindagenSending, setMindagenSending] = useState(false)
  
  // New record form state
  const [newRecord, setNewRecord] = useState({
    crewMemberId: "",
    reason: "ziekte",
    startDate: "",
    endDate: "",
    daysCount: "",
    description: "",
    notes: ""
  })
  
  const { standBackRecords, crew, ships, loading, error, updateStandBackRecord, addStandBackRecord, loadData } = useSupabaseData()

  const downloadMemberOverviewPdf = async (group: any) => {
    if (!group || !group.crewMember) return

    const name = `${group.crewMember.firstName || ""} ${group.crewMember.lastName || ""}`.trim() || "Onbekend"

    const pdfDoc = await PDFDocument.create()
    let page = pdfDoc.addPage()
    const { width, height } = page.getSize()
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
    const fontSize = 10
    const lineHeight = 14
    const margin = 40
    let y = height - margin

    const formatDateShort = (value: string | null | undefined) => {
      if (!value) return "-"
      const d = new Date(value)
      if (isNaN(d.getTime())) return value
      const day = String(d.getDate()).padStart(2, "0")
      const month = String(d.getMonth() + 1).padStart(2, "0")
      const year = String(d.getFullYear()).slice(-2)
      return `${day}-${month}-${year}`
    }

    const ensureSpace = (needed = lineHeight) => {
      if (y - needed < margin) {
        page = pdfDoc.addPage()
        y = page.getSize().height - margin
      }
    }

    const drawText = (text: string, options?: { bold?: boolean; x?: number; size?: number }) => {
      ensureSpace(options?.size ? options.size + 4 : lineHeight)
      const usedFont = options?.bold ? fontBold : font
      page.drawText(text, { x: options?.x ?? margin, y, size: options?.size ?? fontSize, font: usedFont })
      y -= lineHeight
    }

    const drawRule = () => {
      ensureSpace(10)
      page.drawLine({
        start: { x: margin, y: y + 4 },
        end: { x: width - margin, y: y + 4 },
        thickness: 0.75,
      })
      y -= 6
    }

    const drawTableHeader = (cols: Array<{ x: number; label: string; align?: "left" | "right" }>) => {
      ensureSpace(18)
      cols.forEach((col) => {
        page.drawText(col.label, {
          x: col.x,
          y,
          size: fontSize,
          font: fontBold,
        })
      })
      y -= 12
      drawRule()
    }

    const wrapText = (text: string, maxCharsPerLine: number) => {
      const clean = String(text || "-").replace(/[\r\n]+/g, " ").trim()
      if (!clean) return ["-"]
      const words = clean.split(/\s+/)
      const lines: string[] = []
      let current = ""
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word
        if (candidate.length <= maxCharsPerLine) {
          current = candidate
        } else {
          if (current) lines.push(current)
          current = word
        }
      }
      if (current) lines.push(current)
      return lines.length ? lines : ["-"]
    }

    const drawWrappedCell = (text: string, x: number, lineOffset: number, maxCharsPerLine: number) => {
      const lines = wrapText(text, maxCharsPerLine)
      lines.forEach((line, idx) => {
        page.drawText(line, { x, y: y - lineOffset - idx * 11, size: fontSize, font })
      })
      return lines.length
    }

    drawText("Overzicht terug te staan dagen", { bold: true, size: 14 })
    drawText(`Naam: ${name}`)
    drawText(`Geprint op: ${new Date().toLocaleString("nl-NL")}`)
    drawRule()
    drawText(`Terug te staan: ${group.totalRequired ?? 0} dagen`, { bold: true })
    drawText(
      `Overwerk of teruggestaan: ${group.totalIngehaald ?? group.totalReturned + (group.grossCredit ?? 0)} dagen`,
      { bold: true }
    )
    drawText(`Saldo: ${formatStandBackSaldo(group.netSaldo ?? 0)} dagen`, { bold: true })
    if ((group.payoutDays ?? 0) > 0) {
      drawText(`Uitbetaald: ${group.payoutDays} dagen`)
    }
    if ((group.salaryDeductionDays ?? 0) > 0) {
      drawText(`Ingehouden: ${group.salaryDeductionDays} dagen`)
    }

    y -= 4
    drawText("Opgebouwde mindagen", { bold: true, size: 11 })
    drawTableHeader([
      { x: margin, label: "Periode" },
      { x: margin + 170, label: "Dagen" },
      { x: margin + 230, label: "Reden" },
      { x: margin + 320, label: "Omschrijving" },
    ])

    const records = [...(group.records || [])]
      .filter((rec: any) => !isTegoedStandBackRecord(rec))
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || b.startDate || 0).getTime() -
          new Date(a.createdAt || a.startDate || 0).getTime()
      )
    if (records.length === 0) {
      drawText("Geen registraties gevonden.")
    } else {
      for (const rec of records) {
        const linesPeriod = wrapText(`${formatDateShort(rec.startDate)} t/m ${formatDateShort(rec.endDate)}`, 22).length
        const linesDays = wrapText(String(rec.standBackDaysRequired ?? 0), 8).length
        const linesReason = wrapText(rec.reason || "-", 14).length
        const linesDesc = wrapText(rec.description || "-", 28).length
        const maxLines = Math.max(linesPeriod, linesDays, linesReason, linesDesc)
        const rowHeight = Math.max(14, maxLines * 11 + 4)
        ensureSpace(rowHeight + 4)

        drawWrappedCell(`${formatDateShort(rec.startDate)} t/m ${formatDateShort(rec.endDate)}`, margin, 0, 22)
        drawWrappedCell(String(rec.standBackDaysRequired ?? 0), margin + 170, 0, 8)
        drawWrappedCell(rec.reason || "-", margin + 230, 0, 14)
        drawWrappedCell(rec.description || "-", margin + 320, 0, 28)
        y -= rowHeight
      }
    }

    y -= 8
    drawText("Overwerk of teruggestaan", { bold: true, size: 11 })
    drawTableHeader([
      { x: margin, label: "Datum" },
      { x: margin + 70, label: "Periode terug gestaan" },
      { x: margin + 245, label: "Dagen" },
      { x: margin + 300, label: "Waar / notitie" },
    ])

    const pdfHistoryRows = consolidateIngehaaldHistoryForDisplay(
      getGroupIngehaaldHistory(group)
    ).map((entry: any) => ({
      date: entry.date ? formatDateShort(entry.date) : "-",
      period: entry.returnedPeriod || "-",
      days: Number.isFinite(entry.daysCompleted) ? String(entry.daysCompleted) : "-",
      note: String(entry.note || "-").replace(/[\r\n]+/g, " "),
    }))

    if (pdfHistoryRows.length === 0) {
      drawText("Nog geen teruggestane dagen geregistreerd.")
    } else {
      pdfHistoryRows.forEach((h) => {
          const linesDate = wrapText(h.date, 10).length
          const linesPeriod = wrapText(h.period, 26).length
          const linesDays = wrapText(h.days, 8).length
          const linesNote = wrapText(h.note, 28).length
          const maxLines = Math.max(linesDate, linesPeriod, linesDays, linesNote)
          const rowHeight = Math.max(14, maxLines * 11 + 4)
          ensureSpace(rowHeight + 4)

          drawWrappedCell(h.date, margin, 0, 10)
          drawWrappedCell(h.period, margin + 70, 0, 26)
          drawWrappedCell(h.days, margin + 245, 0, 8)
          drawWrappedCell(h.note, margin + 300, 0, 28)
          y -= rowHeight
        })
    }

    const pdfBytes = await pdfDoc.save()
    const blob = new Blob([pdfBytes], { type: "application/pdf" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = `Terug-te-staan-overzicht-${name.replace(/\s+/g, "_")}.pdf`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Openstaand-tab: ook voltooide schuldregels meenemen zodat overwerk-afboekingen in history/totalen blijven
  const openStandBackRecordsRaw = standBackRecords
    .filter(
      (record: any) =>
        (record.stand_back_status === "openstaand" ||
          record.stand_back_status === "voltooid") &&
        !String(record.description || "").includes("[UIT DIENST")
    )
    .map((record: any) => {
      const crewMember = crew.find((c: any) => c.id === record.crew_member_id)
      const ship = crewMember?.ship_id ? ships.find((s: any) => s.id === crewMember.ship_id) : null
      return {
        id: record.id,
        crewMemberId: record.crew_member_id,
        sickLeaveId: record.sick_leave_id,
        startDate: record.start_date,
        endDate: record.end_date,
        daysCount: record.days_count || 0,
        description: record.description || '',
        reason: record.reason || 'ziekte',
        notes: record.notes || '',
        standBackDaysRemaining: record.stand_back_days_remaining || 0,
        standBackDaysRequired: record.stand_back_days_required || 0,
        standBackDaysCompleted: record.stand_back_days_completed || 0,
        standBackHistory: record.stand_back_history || [],
        standBackStatus: record.stand_back_status || 'openstaand',
        archiveStatus: 'openstaand',
        createdAt: record.created_at,
        updatedAt: record.updated_at,
        crewMember: crewMember ? {
          id: crewMember.id,
          firstName: crewMember.first_name,
          lastName: crewMember.last_name,
          position: crewMember.position,
          nationality: crewMember.nationality,
          phone: crewMember.phone,
          email: crewMember.email || "",
          status: crewMember.status || "",
          shipId: crewMember.ship_id,
        } : null,
        ship: ship ? {
          id: ship.id,
          name: ship.name,
        } : null,
      }
    })
    .filter((record) => record.crewMember)

  // Group records by crew member ID
  const groupedByMember = openStandBackRecordsRaw.reduce((acc: any, record: any) => {
    const memberId = record.crewMemberId
    if (!acc[memberId]) {
      acc[memberId] = {
        crewMemberId: memberId,
        crewMember: record.crewMember,
        ship: record.ship,
        records: [],
        totalRequired: 0,
        totalReturned: 0,
        totalOutstanding: 0,
        totalCredit: 0,
      }
    }
    if (!acc[memberId].records.some((r: any) => r.id === record.id)) {
      acc[memberId].records.push(record)
    }
    return acc
  }, {})

  // Convert grouped object to array and sort by total remaining days
  const memberStandBackGroups = Object.values(groupedByMember)
    .map((group: any) => {
      const reconciledRecords = group.records.map(reconcileRecordFieldsFromHistory)
      const totals = computeMemberStandBackTotals(reconciledRecords)
      return {
      ...group,
      records: reconciledRecords,
      ...totals,
      // Use the most recent record for display purposes
      id: group.records[0].id,
      startDate: group.records[0].startDate,
      endDate: group.records[group.records.length - 1].endDate,
      netSaldo: totals.netSaldo,
      standBackDaysRemaining: totals.totalOutstanding,
      standBackDaysRequired: totals.totalRequired,
      standBackDaysCompleted: totals.totalReturned,
      standBackCredit: totals.totalCredit || 0,
    }
    })

  const isSettledGroup = (group: any) =>
    (group.netSaldo ?? 0) === 0 &&
    ((group.totalRequired ?? 0) > 0 ||
      (group.totalIngehaald ?? 0) > 0 ||
      (group.payoutDays ?? 0) > 0 ||
      (group.salaryDeductionDays ?? 0) > 0)

  const openStandBackRecords = memberStandBackGroups
    .filter((group: any) => (group.netSaldo ?? 0) !== 0)
    .sort(
      (a: any, b: any) =>
        Math.abs(b.netSaldo ?? 0) - Math.abs(a.netSaldo ?? 0)
    )

  // Archive records (completed and terminated)
  const archiveRecords = standBackRecords
    .filter((record: any) => record.stand_back_status === 'voltooid')
    .map((record: any) => {
      const crewMember = crew.find((c: any) => c.id === record.crew_member_id)
      const ship = crewMember?.ship_id ? ships.find((s: any) => s.id === crewMember.ship_id) : null
      return {
        id: record.id,
        crewMemberId: record.crew_member_id,
        startDate: record.start_date,
        endDate: record.end_date,
        daysCount: record.days_count || 0,
        description: record.description || '',
        reason: record.reason || 'ziekte',
        notes: record.notes || '',
        standBackDaysRemaining: record.stand_back_days_remaining || 0,
        standBackDaysRequired: record.stand_back_days_required || 0,
        standBackDaysCompleted: record.stand_back_days_completed || 0,
        standBackHistory: record.stand_back_history || [],
        standBackStatus: record.stand_back_status || 'openstaand',
        archiveStatus: record.description?.includes('[UIT DIENST') ? 'gearchiveerd-uitdienst' : 'voltooid',
        archivedAt: record.updated_at, // Use updated_at as proxy for archived_at
        archivedBy: 'Systeem',
        createdAt: record.created_at,
        updatedAt: record.updated_at,
        crewMember: crewMember ? {
          id: crewMember.id,
          firstName: crewMember.first_name,
          lastName: crewMember.last_name,
          position: crewMember.position,
          nationality: crewMember.nationality,
          phone: crewMember.phone,
          email: crewMember.email || "",
          status: crewMember.status || "",
          shipId: crewMember.ship_id,
        } : null,
        ship: ship ? {
          id: ship.id,
          name: ship.name,
        } : null,
      }
    })
    .filter((record) => record.crewMember)

  const archivedIds = new Set(archiveRecords.map((record) => record.id))
  for (const group of memberStandBackGroups.filter(isSettledGroup)) {
    for (const record of group.records) {
      if (isTegoedStandBackRecord(record)) continue
      if (archivedIds.has(record.id)) continue
      archivedIds.add(record.id)
      archiveRecords.push({
        ...record,
        archiveStatus: "voltooid",
        archivedAt: record.updatedAt,
        archivedBy: "Systeem",
      })
    }
  }

  archiveRecords.sort(
    (a, b) => new Date(b.archivedAt || b.updatedAt).getTime() - new Date(a.archivedAt || a.updatedAt).getTime()
  )

  const totalOpenDays = openStandBackRecords.reduce(
    (sum, record) => sum + Math.max(0, -(record.netSaldo ?? 0)),
    0
  )

  // Archive statistics
  const archiveStats = {
    total: archiveRecords.length,
    completed: archiveRecords.filter(r => r.archiveStatus === 'voltooid' && !r.description?.includes('[UIT DIENST')).length,
    terminated: archiveRecords.filter(r => r.archiveStatus === 'gearchiveerd-uitdienst' || r.description?.includes('[UIT DIENST')).length,
    totalRemainingDays: archiveRecords.reduce((sum, record) => sum + record.standBackDaysRemaining, 0)
  }

  // Archive filter state
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'voltooid' | 'gearchiveerd-uitdienst'>('all')
  
  // Filtered archive records
  const filteredArchiveRecords = archiveFilter === 'all' 
    ? archiveRecords 
    : archiveRecords.filter(record => {
      if (archiveFilter === 'voltooid') {
        return record.archiveStatus === 'voltooid' && !record.description?.includes('[UIT DIENST')
      } else if (archiveFilter === 'gearchiveerd-uitdienst') {
        return record.archiveStatus === 'gearchiveerd-uitdienst' || record.description?.includes('[UIT DIENST')
      }
      return true
    })

  

  const getReasonColor = (reason: string) => {
    switch (reason) {
      case 'ziekte':
        return 'bg-red-100 text-red-800'
      case 'vrij genomen':
        return 'bg-blue-100 text-blue-800'
      case 'verlof':
        return 'bg-green-100 text-green-800'
      case 'training':
        return 'bg-purple-100 text-purple-800'
      case 'school':
        return 'bg-yellow-100 text-yellow-800'
      case 'overig':
        return 'bg-gray-100 text-gray-800'
      default:
        return 'bg-gray-100 text-gray-800'
    }
  }

  const getArchiveStatusColor = (status: string) => {
    switch (status) {
      case 'voltooid':
        return 'bg-green-100 text-green-800'
      case 'gearchiveerd-uitdienst':
        return 'bg-orange-100 text-orange-800'
      default:
        return 'bg-gray-100 text-gray-800'
    }
  }

  const applyCreditToTegoedRecord = async (
    tegoedRecord: any,
    creditDays: number,
    historyNote: string,
    period?: { start: string | null; end: string | null }
  ) => {
    const currentRem = Number(tegoedRecord.standBackDaysRemaining ?? 0)
    const newRem = currentRem - creditDays
    const historyEntry = {
      date: new Date().toISOString(),
      daysCompleted: creditDays,
      note: historyNote,
      periodStart: period?.start || null,
      periodEnd: period?.end || null,
      completedBy: "User",
    }
    await updateStandBackRecord(tegoedRecord.id, {
      stand_back_days_remaining: newRem,
      stand_back_history: [...(tegoedRecord.standBackHistory || []), historyEntry],
    })
  }

  const handleAddStandBackDays = async () => {
    if (!selectedRecord || !daysToAdd || Number.parseInt(daysToAdd) <= 0) {
      alert("Vul een geldig aantal dagen in")
      return
    }

    try {
      const daysReturned = Number.parseInt(daysToAdd, 10)
      const allRecords: any[] = selectedRecord.records || [selectedRecord]
      const baseNote = note || "Teruggestaan dagen geregistreerd"
      let left = daysReturned

      const debtRecords = allRecords
        .filter((r: any) => !isTegoedStandBackRecord(r))
        .sort(
          (a: any, b: any) =>
            new Date(a.createdAt || a.startDate || 0).getTime() -
            new Date(b.createdAt || b.startDate || 0).getTime()
        )

      for (const rec of debtRecords) {
        if (left <= 0) break
        const outstanding = getRecordOutstandingDays(rec)
        if (outstanding <= 0) continue

        const apply = Math.min(left, outstanding)
        const historyEntry = {
          date: new Date().toISOString(),
          daysCompleted: apply,
          note: baseNote,
          periodStart: returnedStartDate || null,
          periodEnd: returnedEndDate || null,
          completedBy: "User",
        }
        const previousReturned = getRecordReturnedDays(rec)
        const newReturned = previousReturned + apply
        const required = Number(rec.standBackDaysRequired || 0)
        const newRemaining = Math.max(0, required - newReturned)

        await updateStandBackRecord(rec.id, {
          stand_back_days_completed: newReturned,
          stand_back_days_remaining: newRemaining,
          stand_back_status: newRemaining <= 0 ? "voltooid" : "openstaand",
          stand_back_history: [...(rec.standBackHistory || []), historyEntry],
        })
        left -= apply
      }

      if (left > 0) {
        let tegoedRecord = allRecords.find((r: any) => isTegoedStandBackRecord(r))
        const tegoedNote = `${baseNote} (${left} dag(en) tegoed)`

        if (tegoedRecord) {
          await applyCreditToTegoedRecord(tegoedRecord, left, tegoedNote, {
            start: returnedStartDate || null,
            end: returnedEndDate || null,
          })
        } else {
          const today = new Date().toISOString().slice(0, 10)
          await addStandBackRecord({
            crew_member_id: selectedRecord.crewMemberId,
            start_date: today,
            end_date: today,
            days_count: 0,
            description: "Tegoed overwerk (vooruit ingehaald)",
            reason: OVERWERK_TEGOED_REASON,
            stand_back_days_required: 0,
            stand_back_days_completed: 0,
            stand_back_days_remaining: -left,
            stand_back_status: "openstaand",
            stand_back_history: [
              {
                date: new Date().toISOString(),
                daysCompleted: left,
                note: tegoedNote,
                completedBy: "User",
              },
            ],
          })
        }
      }

      alert(
        `Succesvol ${daysReturned} dag(en) geregistreerd voor ${selectedRecord.crewMember?.firstName} ${selectedRecord.crewMember?.lastName}`
      )
      
      // Reset form
      setDaysToAdd("")
      setNote("")
      setReturnedStartDate("")
      setReturnedEndDate("")
      setIsAddDaysOpen(false)
      setSelectedRecord(null)
      
      // Reload data to refresh the list
      await loadData()
    } catch (error) {
      console.error('Error logging stand back days:', error)
      alert('Fout bij het registreren van teruggestane dagen: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  const currentSalaryMonthKey = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  }

  const formatMonthLabel = (monthKey: string) => {
    const [year, month] = monthKey.split("-").map(Number)
    if (!year || !month) return monthKey
    return new Date(year, month - 1, 1).toLocaleDateString("nl-NL", { month: "long", year: "numeric" })
  }

  const formatEuro = (amount: number) =>
    amount.toLocaleString("nl-NL", { style: "currency", currency: "EUR" })

  const openPayoutDialog = async (group: any) => {
    if ((group.netSaldo ?? 0) <= 0) return
    setPayoutTarget(group)
    setPayoutDaysInput(String(group.netSaldo))
    setPayoutBaseSalary(0)
    if (getOverwerkDayRateEur(group.crewMember?.position) != null) return
    const { data } = await supabase
      .from("loon_bemerkingen")
      .select("base_salary, month_key")
      .eq("crew_id", group.crewMemberId)
      .order("month_key", { ascending: false })
      .limit(8)
    const withSalary = (data || []).find((row: any) => Number(row?.base_salary) > 0)
    if (withSalary) setPayoutBaseSalary(Number(withSalary.base_salary))
  }

  const handlePayoutSaldo = async () => {
    if (!payoutTarget || payoutSaving) return
    const maxDays = Number(payoutTarget.netSaldo ?? 0)
    const days = Number(String(payoutDaysInput).replace(",", "."))
    if (!Number.isFinite(days) || days <= 0) {
      alert("Vul een aantal dagen groter dan 0 in.")
      return
    }
    if (days > maxDays + 0.001) {
      alert(`Je kunt maximaal ${maxDays} dagen uitbetalen.`)
      return
    }

    const roundedDays = Math.round(days * 10) / 10
    const monthKey = currentSalaryMonthKey()
    const position = payoutTarget.crewMember?.position
    const amount = calculateOverwerkAmount(position, roundedDays, payoutBaseSalary)
    const crewRow = crew.find((member: any) => member.id === payoutTarget.crewMemberId)
    const note = amount > 0
      ? `Uitbetaald ${formatEuro(amount)} (${formatMonthLabel(monthKey)})`
      : `Uitbetaald ${roundedDays} dagen (${formatMonthLabel(monthKey)})`

    setPayoutSaving(true)
    try {
      const salary = await adjustSalaryOvertimeDays({
        crewId: payoutTarget.crewMemberId,
        company: crewRow?.company ?? null,
        monthKey,
        deltaDays: roundedDays,
        overtimeNote: "overwerk",
      })
      if (!salary.ok) {
        alert(`Salarismaand ${formatMonthLabel(monthKey)} is afgesloten. De dagen zijn niet uitbetaald.`)
        return
      }

      const historyEntry = {
        date: new Date().toISOString(),
        daysCompleted: roundedDays,
        note,
        completedBy: "Uitbetaling",
        payout: true,
        payoutMonthKey: monthKey,
        payoutAmountEur: amount > 0 ? amount : null,
      }
      const records = payoutTarget.records || []
      const target = records.find((record: any) => isTegoedStandBackRecord(record)) || records[0]
      try {
        if (!target) {
          const today = new Date().toISOString().slice(0, 10)
          await addStandBackRecord({
            crew_member_id: payoutTarget.crewMemberId,
            start_date: today,
            end_date: today,
            days_count: 0,
            description: "Tegoed overwerk (vooruit ingehaald)",
            reason: OVERWERK_TEGOED_REASON,
            stand_back_days_required: 0,
            stand_back_days_completed: 0,
            stand_back_days_remaining: 0,
            stand_back_status: "openstaand",
            stand_back_history: [historyEntry],
          })
        } else {
          await updateStandBackRecord(target.id, {
            stand_back_history: [...(target.standBackHistory || []), historyEntry],
          })
        }
      } catch (historyError) {
        await adjustSalaryOvertimeDays({
          crewId: payoutTarget.crewMemberId,
          company: crewRow?.company ?? null,
          monthKey,
          deltaDays: -roundedDays,
          overtimeNote: "overwerk",
        }).catch(() => {})
        throw historyError
      }

      const amountText = amount > 0 ? ` (${formatEuro(amount)})` : ""
      alert(`${roundedDays} dagen uitbetaald op het loon van ${formatMonthLabel(monthKey)}${amountText}.`)
      setPayoutTarget(null)
      setPayoutDaysInput("")
      await loadData()
    } catch (error) {
      console.error("Error paying out stand-back saldo:", error)
      alert("Uitbetalen is mislukt. Probeer het opnieuw.")
    } finally {
      setPayoutSaving(false)
    }
  }

  const openDeductDialog = async (group: any) => {
    if ((group.netSaldo ?? 0) >= 0) return
    setDeductTarget(group)
    setDeductDaysInput(String(Math.abs(Number(group.netSaldo) || 0)))
    setDeductBaseSalary(0)
    const { data } = await supabase
      .from("loon_bemerkingen")
      .select("base_salary, month_key")
      .eq("crew_id", group.crewMemberId)
      .order("month_key", { ascending: false })
      .limit(8)
    const withSalary = (data || []).find((row: any) => Number(row?.base_salary) > 0)
    if (withSalary) {
      setDeductBaseSalary(Number(withSalary.base_salary))
      return
    }
    const crewRow = crew.find((member: any) => member.id === group.crewMemberId)
    const fallback = Number(
      crewRow?.basis_salaris ?? crewRow?.basissalaris ?? crewRow?.basisSalaris ?? crewRow?.salary ?? 0
    )
    if (fallback > 0) setDeductBaseSalary(fallback)
  }

  const handleDeductMindagen = async () => {
    if (!deductTarget || deductSaving) return
    const maxDays = Math.abs(Number(deductTarget.netSaldo ?? 0))
    const days = Number(String(deductDaysInput).replace(",", "."))
    if (!Number.isFinite(days) || days <= 0) {
      alert("Vul een aantal dagen groter dan 0 in.")
      return
    }
    if (days > maxDays + 0.001) {
      alert(`Je kunt maximaal ${maxDays} dagen inhouden.`)
      return
    }
    const roundedDays = Math.round(days * 10) / 10
    const amount = calculateMindagenDeductionAmount(deductBaseSalary, roundedDays)
    if (amount <= 0) {
      alert("Er is geen basissalaris gevonden. Het bedrag kan niet worden berekend.")
      return
    }

    const monthKey = currentSalaryMonthKey()
    const crewRow = crew.find((member: any) => member.id === deductTarget.crewMemberId)
    const deductionId = `mindagen-${crypto.randomUUID()}`
    const note = `Ingehouden ${formatEuro(amount)} (${formatMonthLabel(monthKey)})`

    setDeductSaving(true)
    try {
      const salary = await adjustSalaryMindagenDeduction({
        crewId: deductTarget.crewMemberId,
        company: crewRow?.company ?? null,
        monthKey,
        deductionId,
        amountEur: amount,
      })
      if (!salary.ok) {
        alert(`Salarismaand ${formatMonthLabel(monthKey)} is afgesloten. De dagen zijn niet ingehouden.`)
        return
      }

      const historyEntry = {
        date: new Date().toISOString(),
        daysCompleted: roundedDays,
        note,
        completedBy: "Inhouding",
        salaryDeduction: true,
        salaryMonthKey: monthKey,
        salaryDeductionId: deductionId,
        payoutAmountEur: amount,
      }
      const records = deductTarget.records || []
      const target = records.find((record: any) => !isTegoedStandBackRecord(record)) || records[0]
      try {
        if (!target) {
          const today = new Date().toISOString().slice(0, 10)
          await addStandBackRecord({
            crew_member_id: deductTarget.crewMemberId,
            start_date: today,
            end_date: today,
            days_count: 0,
            description: "Mindagen ingehouden op salaris",
            reason: "overig",
            stand_back_days_required: 0,
            stand_back_days_completed: 0,
            stand_back_days_remaining: 0,
            stand_back_status: "openstaand",
            stand_back_history: [historyEntry],
          })
        } else {
          await updateStandBackRecord(target.id, {
            stand_back_history: [...(target.standBackHistory || []), historyEntry],
          })
        }
      } catch (historyError) {
        await adjustSalaryMindagenDeduction({
          crewId: deductTarget.crewMemberId,
          company: crewRow?.company ?? null,
          monthKey,
          deductionId,
          amountEur: amount,
          remove: true,
        }).catch(() => {})
        throw historyError
      }

      alert(`${roundedDays} dagen ingehouden op het loon van ${formatMonthLabel(monthKey)} (${formatEuro(amount)}).`)
      setDeductTarget(null)
      setDeductDaysInput("")
      await loadData()
    } catch (error) {
      console.error("Error deducting stand-back days from salary:", error)
      alert("Inhouden is mislukt. Probeer het opnieuw.")
    } finally {
      setDeductSaving(false)
    }
  }

  const handleCreateNewRecord = async () => {
    if (isCreatingRecord) return
    if (!newRecord.crewMemberId || !newRecord.startDate || !newRecord.endDate || !newRecord.daysCount) {
      alert("Vul alle verplichte velden in")
      return
    }

    setIsCreatingRecord(true)
    try {
      const startDate = new Date(newRecord.startDate)
      const endDate = new Date(newRecord.endDate)
      const daysCount = Number.parseInt(newRecord.daysCount)
      
      // Calculate stand-back days (usually 1:1 ratio, but can be customized)
      const standBackDaysRequired = daysCount
      
      await addStandBackRecord({
        id: crypto.randomUUID(), // Generate UUID for the record
        crew_member_id: newRecord.crewMemberId,
        start_date: newRecord.startDate,
        end_date: newRecord.endDate,
        days_count: daysCount,
        reason: newRecord.reason, // Add the reason field
        description: newRecord.description || `Terug-te-staan voor ${newRecord.reason}`,
        notes: newRecord.notes || '', // Add notes field
        stand_back_days_required: standBackDaysRequired,
        stand_back_days_completed: 0,
        stand_back_days_remaining: standBackDaysRequired,
        stand_back_status: 'openstaand',
        stand_back_history: []
      })
      
      alert("Terug-te-staan registratie succesvol toegevoegd!")
      
      // Reset form
      setNewRecord({
        crewMemberId: "",
        reason: "ziekte",
        startDate: "",
        endDate: "",
        daysCount: "",
        description: "",
        notes: ""
      })
      setIsNewRecordOpen(false)
    } catch (error) {
      console.error('Error creating stand-back record:', error)
      alert('Fout bij het aanmaken van registratie: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  const handleArchiveRecord = async (record: any, archiveType: 'completed' | 'terminated') => {
    try {
      if (archiveType === 'completed') {
        // Mark as fully completed
        await updateStandBackRecord(record.id, {
          stand_back_status: 'voltooid',
          stand_back_days_completed: record.standBackDaysRequired,
          stand_back_days_remaining: 0
        })
      } else {
        // Archive with remaining days (terminated employee) - just mark as completed for now
        // We'll use the description field to indicate it's a terminated employee
        const originalDescription = record.description || 'Geen klacht opgegeven'
        await updateStandBackRecord(record.id, {
          stand_back_status: 'voltooid',
          description: `${originalDescription} [UIT DIENST - ${record.standBackDaysRemaining} dagen openstaand]`
          // Keep stand_back_days_remaining as is to show remaining days
        })
      }
      
      const message = archiveType === 'completed' 
        ? `Registratie gemarkeerd als voltooid voor ${record.crewMember?.firstName} ${record.crewMember?.lastName}`
        : `Registratie gearchiveerd (uit dienst) voor ${record.crewMember?.firstName} ${record.crewMember?.lastName} - ${record.standBackDaysRemaining} dagen blijven openstaand`
      
      alert(message)
      setIsArchiveOpen(false)
      setSelectedRecord(null)
    } catch (error) {
      console.error('Error archiving record:', error)
      alert('Fout bij het archiveren: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  const handleDeleteRecord = async (record: any) => {
    const linkedDays = (Array.isArray(record.standBackHistory) ? record.standBackHistory : []).reduce(
      (sum: number, entry: any) => {
        const days = Number(entry?.daysCompleted || 0)
        return sum + (Number.isFinite(days) ? days : 0)
      },
      0
    )
    const linkedLine =
      linkedDays > 0
        ? `\n\nAan deze regel hangen ook ${linkedDays} dag(en) overwerk of teruggestaan. Die verdwijnen mee en het saldo wordt opnieuw berekend.`
        : "\n\nHet totaal terug te staan en het saldo gaan met deze dagen omlaag."
    const confirmMessage = `Weet je zeker dat je deze registratie DEFINITIEF wilt verwijderen?\n\nMedewerker: ${record.crewMember?.firstName} ${record.crewMember?.lastName}\nReden: ${record.reason}\nPeriode: ${new Date(record.startDate).toLocaleDateString("nl-NL")} - ${new Date(record.endDate).toLocaleDateString("nl-NL")}\nDagen: ${record.standBackDaysRequired}${linkedLine}\n\nDeze actie kan NIET ongedaan worden gemaakt!`
    
    if (confirm(confirmMessage)) {
      try {
        console.log('Deleting stand back record:', record.id)
        const { error } = await supabase
          .from('stand_back_records')
          .delete()
          .eq('id', record.id)
        
        if (error) {
          console.error('Error deleting record:', error)
          throw error
        }
        
        alert(`Registratie definitief verwijderd voor ${record.crewMember?.firstName} ${record.crewMember?.lastName}`)
        
        // Reload data to refresh the list
        await loadData()
      } catch (error) {
        console.error('Error deleting record:', error)
        alert('Fout bij het verwijderen: ' + (error instanceof Error ? error.message : String(error)))
      }
    }
  }

  const calculateDaysBetween = (startDate: string, endDate: string) => {
    const start = new Date(startDate)
    const end = new Date(endDate)
    const diffTime = Math.abs(end.getTime() - start.getTime())
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1
    return diffDays
  }

  const getGroupStandBackHistory = (group: any) => {
    const debtRecords = (group.records || []).filter(
      (rec: any) => !isTegoedStandBackRecord(rec)
    )
    const allEntries = debtRecords.flatMap((rec: any) => {
      const history = Array.isArray(rec.standBackHistory) ? rec.standBackHistory : []
      return history
        .map((entry: any, historyIndex: number) => ({ entry, historyIndex }))
        .filter(({ entry }) => isReturnedHistoryEntry(entry))
        .map(({ entry, historyIndex }) => ({
          recordId: rec.id,
          historyIndex,
          recordReason: rec.reason || "onbekend",
          date: entry?.date,
          daysCompleted:
            typeof entry?.daysCompleted === "number"
              ? entry.daysCompleted
              : Number(entry?.daysCompleted || 0),
          note: formatHistoryNoteLabel(entry),
          returnedPeriod: formatHistoryPeriodLabel(entry, rec),
          completedBy: entry?.completedBy,
          periodStart: entry?.periodStart,
          periodEnd: entry?.periodEnd,
          tripId: entry?.tripId,
        }))
    })

    return allEntries.sort(
      (a: any, b: any) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
    )
  }

  const getGroupIngehaaldHistory = (group: any) => {
    const debtEntries = getGroupStandBackHistory(group).map((entry: any) => ({
      ...entry,
      type:
        entry?.completedBy === "Overwerker-systeem"
          ? ("overwerk" as const)
          : ("teruggestaan" as const),
    }))
    const tegoedEntries = (group.records || [])
      .filter((rec: any) => isTegoedStandBackRecord(rec))
      .flatMap((rec: any) => {
        const history = Array.isArray(rec.standBackHistory) ? rec.standBackHistory : []
        return history
          .map((entry: any, historyIndex: number) => ({ entry, historyIndex }))
          .filter(({ entry }) => {
            if (isPayoutHistoryEntry(entry) || isSalaryDeductionHistoryEntry(entry)) return false
            const days =
              typeof entry?.daysCompleted === "number"
                ? entry.daysCompleted
                : Number(entry?.daysCompleted || 0)
            return days > 0
          })
          .map(({ entry, historyIndex }) => ({
            recordId: rec.id,
            historyIndex,
            date: entry?.date,
            daysCompleted:
              typeof entry?.daysCompleted === "number"
                ? entry.daysCompleted
                : Number(entry?.daysCompleted || 0),
            note: formatHistoryNoteLabel(entry),
            returnedPeriod: formatHistoryPeriodLabel(entry, rec),
            completedBy: entry?.completedBy,
            periodStart: entry?.periodStart,
            periodEnd: entry?.periodEnd,
            tripId: entry?.tripId,
            payoutMonthKey: entry?.payoutMonthKey,
            type: "overwerk" as const,
          }))
      })
      .filter((e) => e.daysCompleted > 0)

    const payoutEntries = (group.records || []).flatMap((rec: any) => {
      const history = Array.isArray(rec.standBackHistory) ? rec.standBackHistory : []
      return history
        .map((entry: any, historyIndex: number) => ({ entry, historyIndex }))
        .filter(({ entry }) => isPayoutHistoryEntry(entry))
        .map(({ entry, historyIndex }) => ({
          recordId: rec.id,
          historyIndex,
          date: entry?.date,
          daysCompleted:
            typeof entry?.daysCompleted === "number"
              ? entry.daysCompleted
              : Number(entry?.daysCompleted || 0),
          note: formatHistoryNoteLabel(entry),
          returnedPeriod: formatHistoryPeriodLabel(entry, rec),
          completedBy: entry?.completedBy,
          payoutMonthKey: entry?.payoutMonthKey,
          type: "uitbetaling" as const,
        }))
    })

    const deductionEntries = (group.records || []).flatMap((rec: any) => {
      const history = Array.isArray(rec.standBackHistory) ? rec.standBackHistory : []
      return history
        .map((entry: any, historyIndex: number) => ({ entry, historyIndex }))
        .filter(({ entry }) => isSalaryDeductionHistoryEntry(entry))
        .map(({ entry, historyIndex }) => ({
          recordId: rec.id,
          historyIndex,
          date: entry?.date,
          daysCompleted:
            typeof entry?.daysCompleted === "number"
              ? entry.daysCompleted
              : Number(entry?.daysCompleted || 0),
          note: formatHistoryNoteLabel(entry),
          returnedPeriod: formatHistoryPeriodLabel(entry, rec),
          completedBy: entry?.completedBy,
          salaryMonthKey: entry?.salaryMonthKey,
          salaryDeductionId: entry?.salaryDeductionId,
          type: "inhouding" as const,
        }))
    })

    return consolidateIngehaaldHistoryForDisplay([
      ...debtEntries,
      ...tegoedEntries,
      ...payoutEntries,
      ...deductionEntries,
    ])
  }

  const handleDeleteIngehaaldHistoryEntry = async (
    group: any,
    entry: {
      recordId: string
      historyIndex: number
      daysCompleted: number
      type: string
      returnedPeriod: string
      note: string
      sourceEntries?: Array<{ recordId: string; historyIndex: number }>
    }
  ) => {
    const targets =
      entry.sourceEntries && entry.sourceEntries.length > 0
        ? entry.sourceEntries
        : [{ recordId: entry.recordId, historyIndex: entry.historyIndex }]

    const typeLabel =
      entry.type === "uitbetaling"
        ? "Uitbetaling"
        : entry.type === "inhouding"
          ? "Inhouding"
          : entry.type === "overwerk"
            ? "Overwerk"
            : "Teruggestaan"
    const confirmMsg =
      `Weet je zeker dat je deze regel wilt verwijderen?\n\n` +
      `${entry.daysCompleted} dag(en) (${typeLabel})\n` +
      `Periode: ${entry.returnedPeriod}\n` +
      `${entry.note}\n\n` +
      (entry.type === "uitbetaling"
        ? "De dagen gaan terug op het saldo en van het loon af, als die maand nog open is."
        : entry.type === "inhouding"
          ? "De dagen komen terug op het saldo en het bedrag wordt niet meer ingehouden, als die maand nog open is."
          : "De telling (saldo) wordt opnieuw berekend.")

    if (!confirm(confirmMsg)) return

    if (entry.type === "uitbetaling") {
      const monthKey = String((entry as { payoutMonthKey?: string }).payoutMonthKey || "")
      if (monthKey) {
        const crewRow = crew.find((member: any) => member.id === group.crewMemberId)
        const salary = await adjustSalaryOvertimeDays({
          crewId: group.crewMemberId,
          company: crewRow?.company ?? null,
          monthKey,
          deltaDays: -Number(entry.daysCompleted || 0),
          overtimeNote: "overwerk",
        })
        if (!salary.ok) {
          alert(`Salarismaand ${formatMonthLabel(monthKey)} is afgesloten. Deze uitbetaling kan niet meer worden teruggedraaid.`)
          return
        }
      }
    }

    if (entry.type === "inhouding") {
      const monthKey = String((entry as { salaryMonthKey?: string }).salaryMonthKey || "")
      const deductionId = String((entry as { salaryDeductionId?: string }).salaryDeductionId || "")
      if (monthKey && deductionId) {
        const crewRow = crew.find((member: any) => member.id === group.crewMemberId)
        const salary = await adjustSalaryMindagenDeduction({
          crewId: group.crewMemberId,
          company: crewRow?.company ?? null,
          monthKey,
          deductionId,
          amountEur: 0,
          remove: true,
        })
        if (!salary.ok) {
          alert(`Salarismaand ${formatMonthLabel(monthKey)} is afgesloten. Deze inhouding kan niet meer worden teruggedraaid.`)
          return
        }
      }
    }

    const key =
      targets.length > 1
        ? targets.map((t) => `${t.recordId}-${t.historyIndex}`).join("|")
        : `${targets[0].recordId}-${targets[0].historyIndex}`
    setDeletingHistoryKey(key)

    try {
      const byRecord = new Map<string, number[]>()
      for (const target of targets) {
        const list = byRecord.get(target.recordId) || []
        list.push(target.historyIndex)
        byRecord.set(target.recordId, list)
      }

      for (const [recordId, indices] of byRecord) {
        const record = (group.records || []).find((r: any) => r.id === recordId)
        if (!record) {
          alert("Registratie niet gevonden.")
          return
        }

        const history = Array.isArray(record.standBackHistory)
          ? [...record.standBackHistory]
          : []
        const indexSet = new Set(indices)
        if (indices.some((i) => i < 0 || i >= history.length)) {
          alert("Registratie niet meer gevonden. Vernieuw de pagina.")
          return
        }

        const filtered = history.filter((_, i) => !indexSet.has(i))
        const recordWithHistory = { ...record, standBackHistory: filtered }
        if (isTegoedStandBackRecord(record)) {
          const creditSum = sumCreditDaysFromHistory(recordWithHistory)
          await updateStandBackRecord(record.id, {
            stand_back_days_remaining: creditSum > 0 ? -creditSum : 0,
            stand_back_days_completed: 0,
            stand_back_history: filtered,
            stand_back_status: creditSum > 0 ? "openstaand" : "voltooid",
          })
        } else {
          const required = Number(record.standBackDaysRequired || 0)
          const returned = sumReturnedDaysFromHistory(recordWithHistory)
          const remaining = Math.max(0, required - returned)
          await updateStandBackRecord(record.id, {
            stand_back_days_completed: returned,
            stand_back_days_remaining: remaining,
            stand_back_status: remaining <= 0 ? "voltooid" : "openstaand",
            stand_back_history: filtered,
          })
        }
      }

      await loadData()
    } catch (error) {
      console.error("Error deleting history entry:", error)
      alert(
        `Fout bij verwijderen: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      setDeletingHistoryKey(null)
    }
  }

  const toggleMemberDetail = (memberId: string, section: "open" | "ingehaald") => {
    setExpandedDetailByMember((prev) => ({
      ...prev,
      [memberId]: prev[memberId] === section ? null : section,
    }))
  }

  const handleExportArchive = () => {
    // Create CSV content
    const csvHeaders = [
      'Medewerker',
      'Reden',
      'Periode Van',
      'Periode Tot',
      'Aantal Dagen',
      'Voltooid',
      'Openstaand',
      'Status',
      'Gearchiveerd Op',
      'Beschrijving',
      'Opmerkingen'
    ]

    const csvRows = archiveRecords.map(record => [
      `${record.crewMember?.firstName || ''} ${record.crewMember?.lastName || ''}`,
      record.reason,
      new Date(record.startDate).toLocaleDateString("nl-NL"),
      new Date(record.endDate).toLocaleDateString("nl-NL"),
      record.daysCount,
      record.standBackDaysCompleted,
      record.standBackDaysRemaining,
      record.description?.includes('[UIT DIENST') ? 'Uit Dienst' : 'Voltooid',
      record.archivedAt ? new Date(record.archivedAt).toLocaleDateString("nl-NL") : '',
      record.description?.includes('[UIT DIENST') 
        ? record.description.split(' [UIT DIENST')[0] 
        : record.description || '',
      record.notes || ''
    ])

    const csvContent = [csvHeaders, ...csvRows]
      .map(row => row.map(field => `"${field}"`).join(','))
      .join('\n')

    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `terug-te-staan-archief-${new Date().toISOString().split('T')[0]}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleDateChange = (field: 'startDate' | 'endDate', value: string) => {
    setNewRecord(prev => {
      const updated = { ...prev, [field]: value }
      
      // Auto-calculate days if both dates are set
      if (updated.startDate && updated.endDate) {
        const days = calculateDaysBetween(updated.startDate, updated.endDate)
        updated.daysCount = days.toString()
      }
      
      return updated
    })
  }

  const mindagenMailPeople = openStandBackRecords
    .filter((group: any) => (group.netSaldo ?? 0) < 0)
    .map((group: any) => {
      const status = String(group.crewMember?.status || "").toLowerCase()
      const outOfService = groupIsOutOfService(group)
      const email = String(group.crewMember?.email || "").trim()
      return {
        id: String(group.crewMemberId),
        name: `${group.crewMember?.firstName || ""} ${group.crewMember?.lastName || ""}`.trim(),
        days: Math.abs(Number(group.netSaldo) || 0),
        email,
        outOfService,
        sick: status === "ziek",
        absent: status === "afwezig",
        selectable: !outOfService && Boolean(email),
      }
    })
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, "nl"))

  const openMindagenMail = () => {
    setMindagenSelected(
      mindagenMailPeople.filter((person) => person.selectable && !person.sick && !person.absent).map((person) => person.id)
    )
    setMindagenMailOpen(true)
  }

  const sendMindagenMail = async () => {
    const crewIds = mindagenMailPeople
      .filter((person) => person.selectable && mindagenSelected.includes(person.id))
      .map((person) => person.id)
    if (crewIds.length === 0) {
      alert("Vink minstens één persoon aan.")
      return
    }
    setMindagenSending(true)
    try {
      const response = await authenticatedFetch("/api/send-mindagen-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ crewIds }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "E-mail versturen mislukt")
      }
      const sent = Array.isArray(result.sent) ? result.sent : []
      const skipped = Array.isArray(result.skipped) ? result.skipped : []
      const skippedText = skipped.length
        ? `\n\nNiet verstuurd:\n${skipped.map((item: { name: string; reason: string }) => `${item.name}: ${item.reason}`).join("\n")}`
        : ""
      const copyText = result.copyTo ? ` ${result.copyTo} ontvangt een kopie.` : ""
      alert(`Mail verstuurd naar ${sent.length} ${sent.length === 1 ? "persoon" : "personen"}.${copyText}${skippedText}`)
      setMindagenMailOpen(false)
    } catch (error) {
      alert(error instanceof Error ? error.message : "E-mail versturen mislukt")
    } finally {
      setMindagenSending(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div>
                <h1 className="text-2xl font-bold">Terug-te-staan Dagen Beheer</h1>
                <p className="text-sm text-gray-600">Beheer alle terug-te-staan situaties: ziekte, verlof, training en meer</p>
              </div>
              <div className="flex items-center space-x-2">
                <UserClock className="w-5 h-5" />
                <Badge variant="destructive">
                  {totalOpenDays} dagen totaal
                </Badge>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Button type="button" variant="outline" onClick={openMindagenMail}>
                <Mail className="w-4 h-4 mr-2" />
                Mail over mindagen
              </Button>
              <Dialog open={isNewRecordOpen} onOpenChange={setIsNewRecordOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="w-4 h-4 mr-2" />
                    Nieuwe Registratie
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>Nieuwe Terug-te-staan Registratie</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="crewMember">Medewerker *</Label>
                        <Select value={newRecord.crewMemberId} onValueChange={(value) => setNewRecord(prev => ({ ...prev, crewMemberId: value }))}>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecteer medewerker" />
                          </SelectTrigger>
                          <SelectContent>
                            {crew.filter(c => c.status !== 'uit-dienst').map((member) => (
                              <SelectItem key={member.id} value={member.id}>
                                {member.first_name} {member.last_name} - {member.position}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      
                      <div>
                        <Label htmlFor="reason">Reden *</Label>
                        <Select value={newRecord.reason} onValueChange={(value) => setNewRecord(prev => ({ ...prev, reason: value }))}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ziekte">Ziekte</SelectItem>
                            <SelectItem value="vrij genomen">Vrij genomen</SelectItem>
                            <SelectItem value="verlof">Verlof</SelectItem>
                            <SelectItem value="training">Training</SelectItem>
                            <SelectItem value="school">School</SelectItem>
                            <SelectItem value="overig">Overig</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <Label htmlFor="startDate">Van datum *</Label>
                        <Input
                          id="startDate"
                          type="date"
                          value={newRecord.startDate}
                          onChange={(e) => handleDateChange('startDate', e.target.value)}
                        />
                      </div>
                      
                      <div>
                        <Label htmlFor="endDate">Tot datum *</Label>
                        <Input
                          id="endDate"
                          type="date"
                          value={newRecord.endDate}
                          onChange={(e) => handleDateChange('endDate', e.target.value)}
                        />
                      </div>
                      
                      <div>
                        <Label htmlFor="daysCount">Aantal dagen *</Label>
                        <Input
                          id="daysCount"
                          type="number"
                          min="1"
                          value={newRecord.daysCount}
                          onChange={(e) => setNewRecord(prev => ({ ...prev, daysCount: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div>
                      <Label htmlFor="description">Beschrijving</Label>
                      <Textarea
                        id="description"
                        value={newRecord.description}
                        onChange={(e) => setNewRecord(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Bijv. 'Griep', 'Persoonlijke omstandigheden', etc."
                        rows={2}
                      />
                    </div>

                    <div>
                      <Label htmlFor="notes">Opmerkingen</Label>
                      <Textarea
                        id="notes"
                        value={newRecord.notes}
                        onChange={(e) => setNewRecord(prev => ({ ...prev, notes: e.target.value }))}
                        placeholder="Extra informatie over de situatie"
                        rows={2}
                      />
                    </div>

                    <div className="flex justify-end space-x-2">
                      <Button variant="outline" onClick={() => setIsNewRecordOpen(false)}>
                        Annuleren
                      </Button>
                      <Button onClick={handleCreateNewRecord} disabled={isCreatingRecord}>
                        {isCreatingRecord ? "Bezig..." : "Registratie Aanmaken"}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Dialog open={mindagenMailOpen} onOpenChange={setMindagenMailOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Mail over mindagen</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">
            Vink aan wie de mail krijgt. Ziek en afwezig staan uit. Uit dienst krijgt geen mail. Een kopie gaat naar willem@bamalite.com.
          </p>
          {mindagenMailPeople.length === 0 ? (
            <p className="text-sm text-gray-500">Niemand heeft nog mindagen openstaan.</p>
          ) : (
            <div className="max-h-[65vh] space-y-2 overflow-y-auto pr-1">
              {mindagenMailPeople.map((person) => {
                const note = person.outOfService
                  ? "Uit dienst"
                  : !person.email
                    ? "Geen e-mailadres"
                    : person.sick
                      ? "Ziek"
                      : person.absent
                        ? "Afwezig"
                        : ""
                return (
                  <div
                    key={person.id}
                    className={`flex items-center gap-3 rounded-md border px-3 py-2 ${person.selectable ? "" : "opacity-60"}`}
                  >
                    <Checkbox
                      checked={person.selectable && mindagenSelected.includes(person.id)}
                      disabled={!person.selectable}
                      onCheckedChange={(checked) => {
                        setMindagenSelected((current) =>
                          checked
                            ? [...new Set([...current, person.id])]
                            : current.filter((id) => id !== person.id)
                        )
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-gray-900">{person.name}</span>
                      {note ? <span className="block text-xs text-red-700">{note}</span> : null}
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-orange-800">{person.days} dagen</span>
                  </div>
                )
              })}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMindagenMailOpen(false)}>
              Annuleren
            </Button>
            <Button type="button" onClick={() => void sendMindagenMail()} disabled={mindagenSending || mindagenMailPeople.every((person) => !person.selectable)}>
              {mindagenSending ? "Bezig..." : "Versturen"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Main Content with Tabs */}
      <Tabs defaultValue="openstaand" className="space-y-4">
        <TabsList>
          <TabsTrigger value="openstaand">
            Alle registraties ({openStandBackRecords.length})
          </TabsTrigger>
          <TabsTrigger value="archief">
            Archief ({archiveRecords.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="openstaand" className="space-y-4">
          <Card>
            <CardContent className="pt-6">
              <div className="space-y-4">
                {openStandBackRecords.map((group: any) => (
                  <div
                    key={group.crewMemberId}
                    className={`bg-white border-2 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow ${
                      groupIsOutOfService(group) ? "border-red-400 bg-red-50" : "border-gray-300"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center space-x-4">
                        <Avatar className="w-12 h-12">
                          <AvatarFallback className="bg-orange-100 text-orange-700">
                            {group.crewMember?.firstName?.[0] || '?'}
                            {group.crewMember?.lastName?.[0] || '?'}
                          </AvatarFallback>
                        </Avatar>

                        <div>
                          <div className="flex items-center space-x-2 mb-1">
                            <h4 className="font-medium text-gray-900">
                              {group.crewMember?.firstName || 'Onbekend'} {group.crewMember?.lastName || 'Medewerker'}
                            </h4>
                            <span className="text-lg">{getNationalityFlag(group.crewMember?.nationality || 'NL')}</span>
                            <Badge variant="outline" className="text-xs">
                              {group.crewMember?.nationality || 'NL'}
                            </Badge>
                            {groupIsOutOfService(group) ? (
                              <Badge className="bg-red-600 text-white hover:bg-red-600">Uit dienst</Badge>
                            ) : null}
                          </div>

                          <div className="flex items-center space-x-4 text-sm text-gray-600">
                            <span className="font-medium">{group.crewMember?.position || 'Onbekend'}</span>
                            {group.ship && (
                              <div className="flex items-center space-x-1">
                                <Ship className="w-3 h-3" />
                                <span>{group.ship.name}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {(group.netSaldo ?? 0) > 0 ? (
                          <button type="button" onClick={() => void openPayoutDialog(group)}>
                            <Badge
                              variant="outline"
                              className="text-sm border bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                            >
                              Saldo: {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                            </Badge>
                          </button>
                        ) : (group.netSaldo ?? 0) < 0 ? (
                          <button type="button" onClick={() => void openDeductDialog(group)}>
                            <Badge
                              variant="outline"
                              className="text-sm border bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100 cursor-pointer"
                            >
                              Saldo: {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                            </Badge>
                          </button>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-sm border bg-gray-50 text-gray-800 border-gray-200"
                          >
                            Saldo: {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => downloadMemberOverviewPdf(group)}
                          className="flex items-center"
                        >
                          <Download className="w-4 h-4 mr-1" />
                          Overzicht
                        </Button>
                        <Dialog
                          open={isAddDaysOpen && selectedRecord?.crewMemberId === group.crewMemberId}
                          onOpenChange={(open) => {
                            setIsAddDaysOpen(open)
                            if (open) setSelectedRecord(group)
                            else setSelectedRecord(null)
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button variant="outline" size="sm">
                              <Plus className="w-4 h-4 mr-2" />
                              Teruggestaan registreren
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                            <DialogHeader>
                              <DialogTitle>
                                Teruggestaan registreren - {group.crewMember?.firstName || 'Onbekend'} {group.crewMember?.lastName || 'Medewerker'}
                              </DialogTitle>
                            </DialogHeader>
                            <div className="space-y-4">
                              <div className="bg-gray-50 p-3 rounded-lg">
                                <p className="text-sm text-gray-600">
                                  <strong>Terug te staan:</strong> {group.totalRequired ?? 0} dagen
                                </p>
                                <p className="text-sm text-gray-600">
                                  <strong>Overwerk of teruggestaan:</strong>{" "}
                                  {group.totalIngehaald ??
                                    (group.totalReturned ?? 0) + (group.grossCredit ?? 0)}{" "}
                                  dagen
                                </p>
                                <p className="text-sm text-gray-600">
                                  <strong>Saldo:</strong> {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                                </p>
                              </div>

                              <div>
                                <Label htmlFor="days">Aantal dagen terug gestaan</Label>
                                <Input
                                  id="days"
                                  type="number"
                                  min="1"
                                  value={daysToAdd}
                                  onChange={(e) => setDaysToAdd(e.target.value)}
                                  placeholder="Aantal dagen"
                                />
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <Label htmlFor="returned-start">Periode terug gestaan - van</Label>
                                  <Input
                                    id="returned-start"
                                    type="date"
                                    value={returnedStartDate}
                                    onChange={(e) => setReturnedStartDate(e.target.value)}
                                  />
                                </div>
                                <div>
                                  <Label htmlFor="returned-end">Periode terug gestaan - tot</Label>
                                  <Input
                                    id="returned-end"
                                    type="date"
                                    value={returnedEndDate}
                                    onChange={(e) => setReturnedEndDate(e.target.value)}
                                  />
                                </div>
                              </div>

                              <div>
                                <Label htmlFor="note">Notitie (optioneel)</Label>
                                <Textarea
                                  id="note"
                                  value={note}
                                  onChange={(e) => setNote(e.target.value)}
                                  placeholder="Bijv. 'Terug gestaan op MS Bellona van 15-20 januari'"
                                  rows={3}
                                />
                              </div>

                              <div className="flex justify-end space-x-2">
                                <Button variant="outline" onClick={() => setIsAddDaysOpen(false)}>
                                  Annuleren
                                </Button>
                                <Button onClick={handleAddStandBackDays}>Registreren</Button>
                              </div>
                            </div>
                          </DialogContent>
                        </Dialog>

                        <Dialog
                          open={isArchiveOpen && selectedRecord?.crewMemberId === group.crewMemberId}
                          onOpenChange={(open) => {
                            setIsArchiveOpen(open)
                            if (open) setSelectedRecord(group)
                            else setSelectedRecord(null)
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button variant="outline" size="sm">
                              <Archive className="w-4 h-4 mr-2" />
                              Archiveren
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                            <DialogHeader>
                              <DialogTitle>
                                Registratie Archiveren - {group.crewMember?.firstName || 'Onbekend'} {group.crewMember?.lastName || 'Medewerker'}
                              </DialogTitle>
                            </DialogHeader>
                            <div className="space-y-4">
                              <div className="bg-gray-50 p-3 rounded-lg">
                                <p className="text-sm text-gray-600">
                                  <strong>Totaal mindagen:</strong> {group.totalRequired} dagen
                                </p>
                                <p className="text-sm text-gray-600">
                                  <strong>Aantal registraties:</strong> {group.records.length}
                                </p>
                              </div>

                              {/* Show all records */}
                              {group.records.length > 0 && (
                                <div className="bg-blue-50 p-3 rounded-lg">
                                  <p className="text-sm font-medium text-blue-900 mb-2">
                                    Alle registraties die gearchiveerd worden:
                                  </p>
                                  <div className="space-y-2">
                                    {group.records.map((rec: any) => (
                                      <div key={rec.id} className="bg-white p-2 rounded text-xs">
                                        <div className="flex justify-between items-center">
                                          <div>
                                            <Badge className={`text-xs ${getReasonColor(rec.reason)}`}>
                                              {rec.reason}
                                            </Badge>
                                            <span className="ml-2 text-gray-600">
                                              {new Date(rec.startDate).toLocaleDateString("nl-NL")} - {new Date(rec.endDate).toLocaleDateString("nl-NL")}
                                            </span>
                                          </div>
                                          <Badge variant="secondary" className="text-xs">
                                            {rec.standBackDaysRequired} mindagen opgebouwd
                                          </Badge>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="space-y-2">
                                <Button 
                                  className="w-full" 
                                  onClick={() => {
                                    // Archive all records as completed
                                    group.records.forEach((rec: any) => {
                                      handleArchiveRecord(rec, 'completed')
                                    })
                                  }}
                                >
                                  <CheckCircle className="w-4 h-4 mr-2" />
                                  Markeer Alle Als Voltooid
                                </Button>
                                <Button 
                                  variant="outline" 
                                  className="w-full" 
                                  onClick={() => {
                                    // Archive all records as terminated
                                    group.records.forEach((rec: any) => {
                                      handleArchiveRecord(rec, 'terminated')
                                    })
                                  }}
                                >
                                  <UserX className="w-4 h-4 mr-2" />
                                  Archiveer Alle (Uit Dienst)
                                </Button>
                              </div>

                              <div className="flex justify-end">
                                <Button variant="outline" onClick={() => setIsArchiveOpen(false)}>
                                  Annuleren
                                </Button>
                              </div>
                            </div>
                          </DialogContent>
                        </Dialog>
                      </div>
                    </div>

                    <div className="border-t pt-4 mt-4">
                      <label className="text-sm font-semibold text-gray-800 mb-3 block">
                        Teruggestaan overzicht
                      </label>
                      <div className="mb-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-sm">
                        <button
                          type="button"
                          onClick={() => toggleMemberDetail(group.crewMemberId, "open")}
                          className={`text-left rounded px-3 py-2 border transition ${
                            expandedDetailByMember[group.crewMemberId] === "open"
                              ? "bg-orange-100 border-orange-300"
                              : "bg-orange-50 border-orange-100 hover:bg-orange-100"
                          }`}
                        >
                          <span className="text-gray-600">Terug te staan</span>
                          <div className="font-semibold text-orange-800">
                            {group.totalRequired ?? 0} dagen
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMemberDetail(group.crewMemberId, "ingehaald")}
                          className={`text-left rounded px-3 py-2 border transition ${
                            expandedDetailByMember[group.crewMemberId] === "ingehaald"
                              ? "bg-green-100 border-green-300"
                              : "bg-green-50 border-green-100 hover:bg-green-100"
                          }`}
                        >
                          <span className="text-gray-600">Overwerk of teruggestaan</span>
                          <div className="font-semibold text-green-800">
                            {group.totalIngehaald ??
                              (group.totalReturned ?? 0) + (group.grossCredit ?? 0)}{" "}
                            dagen
                          </div>
                        </button>
                        {(group.netSaldo ?? 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => void openPayoutDialog(group)}
                            className="text-left rounded px-3 py-2 border bg-emerald-50 border-emerald-100 hover:bg-emerald-100 transition"
                          >
                            <span className="text-gray-600">Saldo</span>
                            <div className="font-semibold text-emerald-800">
                              {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                            </div>
                            <p className="text-xs text-emerald-700 mt-0.5">Klik om uit te betalen</p>
                            {(group.payoutDays ?? 0) > 0 ? (
                              <p className="text-xs text-gray-500">Al uitbetaald: {group.payoutDays} dagen</p>
                            ) : null}
                          </button>
                        ) : (group.netSaldo ?? 0) < 0 ? (
                          <button
                            type="button"
                            onClick={() => void openDeductDialog(group)}
                            className="text-left rounded px-3 py-2 border bg-orange-50 border-orange-100 hover:bg-orange-100 transition"
                          >
                            <span className="text-gray-600">Saldo</span>
                            <div className="font-semibold text-orange-800">
                              {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                            </div>
                            <p className="text-xs text-orange-700 mt-0.5">Klik om in te houden</p>
                            {(group.salaryDeductionDays ?? 0) > 0 ? (
                              <p className="text-xs text-gray-500">Al ingehouden: {group.salaryDeductionDays} dagen</p>
                            ) : null}
                          </button>
                        ) : (
                          <div className="rounded px-3 py-2 border bg-gray-50 border-gray-100">
                            <span className="text-gray-600">Saldo</span>
                            <div className="font-semibold text-gray-800">
                              {formatStandBackSaldo(group.netSaldo ?? 0)} dagen
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">
                              {formatStandBackSaldoHint(group.netSaldo ?? 0)}
                              {(group.payoutDays ?? 0) > 0 ? ` · uitbetaald ${group.payoutDays} dagen` : ""}
                              {(group.salaryDeductionDays ?? 0) > 0 ? ` · ingehouden ${group.salaryDeductionDays} dagen` : ""}
                            </p>
                          </div>
                        )}
                      </div>

                      {expandedDetailByMember[group.crewMemberId] === "open" &&
                        (group.totalRequired ?? 0) === 0 ? (
                          <p className="text-sm text-gray-500">Geen opgebouwde mindagen.</p>
                        ) : expandedDetailByMember[group.crewMemberId] === "open" ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm border-collapse">
                            <thead>
                              <tr className="bg-gray-100">
                                <th className="border px-2 py-2 text-left">Periode</th>
                                <th className="border px-2 py-2 text-right">Dagen</th>
                                <th className="border px-2 py-2 text-left">Reden</th>
                                <th className="border px-2 py-2 text-left">Omschrijving</th>
                                <th className="border px-2 py-2 text-left">Notitie</th>
                                <th className="border px-2 py-2 text-center w-12">
                                  <span className="sr-only">Actie</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...group.records]
                                .filter((rec: any) => !isTegoedStandBackRecord(rec))
                                .sort(
                                  (a: any, b: any) =>
                                    new Date(b.createdAt || b.startDate || 0).getTime() -
                                    new Date(a.createdAt || a.startDate || 0).getTime()
                                )
                                .map((rec: any, index: number) => (
                                  <tr
                                    key={rec.id}
                                    className={index % 2 === 0 ? "bg-white" : "bg-gray-50"}
                                  >
                                    <td className="border px-2 py-1">
                                      {new Date(rec.startDate).toLocaleDateString("nl-NL")} -{" "}
                                      {new Date(rec.endDate).toLocaleDateString("nl-NL")}
                                    </td>
                                    <td className="border px-2 py-1 text-right font-medium">
                                      {rec.standBackDaysRequired}
                                    </td>
                                    <td className="border px-2 py-1">{rec.reason}</td>
                                    <td className="border px-2 py-1">{rec.description || "-"}</td>
                                    <td className="border px-2 py-1">{rec.notes || "-"}</td>
                                    <td className="border px-2 py-1 text-center">
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-7 w-7 text-red-600 hover:text-red-700 hover:bg-red-50"
                                        title="Registratie verwijderen"
                                        aria-label="Registratie verwijderen"
                                        onClick={() => handleDeleteRecord(rec)}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </Button>
                                    </td>
                                  </tr>
                                ))}
                              <tr className="bg-orange-50 font-semibold">
                                <td className="border px-2 py-1">Totaal opgebouwd</td>
                                <td className="border px-2 py-1 text-right text-orange-800">
                                  {group.totalRequired ?? 0}
                                </td>
                                <td className="border px-2 py-1" colSpan={4} />
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      {expandedDetailByMember[group.crewMemberId] === "ingehaald" && (
                        getGroupIngehaaldHistory(group).length === 0 ? (
                          <p className="text-sm text-gray-500">
                            Nog geen overwerk of teruggestaan geregistreerd.
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm border-collapse">
                              <thead>
                                <tr className="bg-gray-100">
                                  <th className="border px-2 py-2 text-left">Datum</th>
                                  <th className="border px-2 py-2 text-left">Type</th>
                                  <th className="border px-2 py-2 text-right">Dagen</th>
                                  <th className="border px-2 py-2 text-left">Periode</th>
                                  <th className="border px-2 py-2 text-left">Notitie</th>
                                  <th className="border px-2 py-2 text-center w-12">
                                    <span className="sr-only">Actie</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {getGroupIngehaaldHistory(group).map((entry: any, index: number) => {
                                  const deleteKey =
                                    entry.sourceEntries?.length > 1
                                      ? entry.sourceEntries
                                          .map(
                                            (s: { recordId: string; historyIndex: number }) =>
                                              `${s.recordId}-${s.historyIndex}`
                                          )
                                          .join("|")
                                      : `${entry.recordId}-${entry.historyIndex}`
                                  return (
                                  <tr
                                    key={`${deleteKey}-${entry.type}-${index}`}
                                    className={index % 2 === 0 ? "bg-white" : "bg-gray-50"}
                                  >
                                    <td className="border px-2 py-1">
                                      {entry.date
                                        ? new Date(entry.date).toLocaleDateString("nl-NL")
                                        : "-"}
                                    </td>
                                    <td className="border px-2 py-1">
                                      {entry.type === "uitbetaling"
                                        ? "Uitbetaling"
                                        : entry.type === "inhouding"
                                          ? "Inhouding"
                                          : entry.type === "overwerk"
                                            ? "Overwerk"
                                            : "Teruggestaan"}
                                    </td>
                                    <td className="border px-2 py-1 text-right font-medium">
                                      {entry.daysCompleted}
                                    </td>
                                    <td className="border px-2 py-1">{entry.returnedPeriod}</td>
                                    <td className="border px-2 py-1">
                                      {entry.note}
                                    </td>
                                    <td className="border px-2 py-1 text-center">
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-7 w-7 text-red-600 hover:text-red-700 hover:bg-red-50"
                                        title="Regel verwijderen"
                                        aria-label="Regel verwijderen"
                                        disabled={deletingHistoryKey === deleteKey}
                                        onClick={() =>
                                          handleDeleteIngehaaldHistoryEntry(group, entry)
                                        }
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </Button>
                                    </td>
                                  </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {openStandBackRecords.length === 0 && (
                <div className="text-center py-8">
                  <CheckCircle className="w-12 h-12 text-green-300 mx-auto mb-4" />
                  <p className="text-gray-500">Geen registraties gevonden</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="archief" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center space-x-2">
                  <Archive className="w-5 h-5" />
                  <span>Archief</span>
                </CardTitle>
                <Button variant="outline" size="sm" onClick={handleExportArchive}>
                  <Download className="w-4 h-4 mr-2" />
                  Exporteer CSV
                </Button>
              </div>
              
              {/* Archive Statistics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                <div className="bg-blue-50 p-3 rounded-lg">
                  <div className="text-2xl font-bold text-blue-600">{archiveStats.total}</div>
                  <div className="text-sm text-blue-600">Totaal Gearchiveerd</div>
                </div>
                <div className="bg-green-50 p-3 rounded-lg">
                  <div className="text-2xl font-bold text-green-600">{archiveStats.completed}</div>
                  <div className="text-sm text-green-600">Volledig Voltooid</div>
                </div>
                <div className="bg-orange-50 p-3 rounded-lg">
                  <div className="text-2xl font-bold text-orange-600">{archiveStats.terminated}</div>
                  <div className="text-sm text-orange-600">Uit Dienst</div>
                </div>
                <div className="bg-red-50 p-3 rounded-lg">
                  <div className="text-2xl font-bold text-red-600">{archiveStats.totalRemainingDays}</div>
                  <div className="text-sm text-red-600">Dagen Nog Openstaand</div>
                </div>
              </div>

              {/* Archive Filter */}
              <div className="flex items-center space-x-2 mt-4">
                <span className="text-sm font-medium text-gray-700">Filter:</span>
                <Button
                  variant={archiveFilter === 'all' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setArchiveFilter('all')}
                >
                  Alle ({archiveRecords.length})
                </Button>
                <Button
                  variant={archiveFilter === 'voltooid' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setArchiveFilter('voltooid')}
                >
                  Voltooid ({archiveStats.completed})
                </Button>
                <Button
                  variant={archiveFilter === 'gearchiveerd-uitdienst' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setArchiveFilter('gearchiveerd-uitdienst')}
                >
                  Uit Dienst ({archiveStats.terminated})
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {filteredArchiveRecords.map((record) => (
                  <div key={record.id} className="border rounded-lg p-4 bg-gray-50">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center space-x-4">
                        <Avatar className="w-12 h-12">
                          <AvatarFallback className="bg-gray-100 text-gray-700">
                            {record.crewMember?.firstName?.[0] || '?'}
                            {record.crewMember?.lastName?.[0] || '?'}
                          </AvatarFallback>
                        </Avatar>

                        <div>
                          <div className="flex items-center space-x-2 mb-1">
                            <h4 className="font-medium text-gray-900">
                              {record.crewMember?.firstName || 'Onbekend'} {record.crewMember?.lastName || 'Medewerker'}
                            </h4>
                            <span className="text-lg">{getNationalityFlag(record.crewMember?.nationality || 'NL')}</span>
                            <Badge variant="outline" className="text-xs">
                              {record.crewMember?.nationality || 'NL'}
                            </Badge>
                            <Badge className={`text-xs ${getReasonColor(record.reason)}`}>
                              {record.reason}
                            </Badge>
                            {isOutOfServiceStatus(record.crewMember?.status) || String(record.description || "").includes("[UIT DIENST") ? (
                              <Badge className="bg-red-600 text-white hover:bg-red-600">Uit dienst</Badge>
                            ) : (
                              <Badge className={`text-xs ${getArchiveStatusColor("voltooid")}`}>Voltooid</Badge>
                            )}
                          </div>

                          <div className="flex items-center space-x-4 text-sm text-gray-600">
                            <span className="font-medium">{record.crewMember?.position || 'Onbekend'}</span>
                            {record.ship && (
                              <div className="flex items-center space-x-1">
                                <Ship className="w-3 h-3" />
                                <span>{record.ship.name}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-sm text-gray-600">
                          Gearchiveerd: {record.archivedAt ? new Date(record.archivedAt).toLocaleDateString("nl-NL") : 'Onbekend'}
                        </div>
                        {record.standBackDaysRemaining > 0 && (
                          <Badge variant="destructive" className="text-sm mt-1">
                            {record.standBackDaysRemaining} dagen openstaand
                          </Badge>
                        )}
                        <div className="mt-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDeleteRecord(record)}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                          >
                            <Trash2 className="w-4 h-4 mr-1" />
                            Verwijder
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Archive Details */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <label className="text-xs font-medium text-gray-500">Periode</label>
                        <p className="font-medium">
                          {new Date(record.startDate).toLocaleDateString("nl-NL")} -{" "}
                          {new Date(record.endDate).toLocaleDateString("nl-NL")}
                        </p>
                      </div>

                      <div>
                        <label className="text-xs font-medium text-gray-500">Duur</label>
                        <p className="font-medium">{record.daysCount} dagen</p>
                      </div>

                      <div>
                        <label className="text-xs font-medium text-gray-500">Voltooid</label>
                        <p className="font-medium">{record.standBackDaysCompleted}/{record.standBackDaysRequired}</p>
                      </div>

                      <div>
                        <label className="text-xs font-medium text-gray-500">Status</label>
                        <p className="font-medium">
                          {record.description?.includes('[UIT DIENST') ? 'Uit Dienst' : 'Volledig ingehaald'}
                        </p>
                      </div>
                    </div>

                    {record.description && (
                      <div className="mt-4">
                        <label className="text-xs font-medium text-gray-500">Beschrijving</label>
                        <p className="text-sm text-gray-700 mt-1">
                          {record.description.includes('[UIT DIENST') 
                            ? record.description.split(' [UIT DIENST')[0] 
                            : record.description}
                        </p>
                        {record.description.includes('[UIT DIENST') && (
                          <p className="text-xs text-orange-600 mt-1 font-medium">
                            {record.description.split('[UIT DIENST')[1].replace(']', '')}
                          </p>
                        )}
                      </div>
                    )}

                    {record.notes && (
                      <div className="mt-4">
                        <label className="text-xs font-medium text-gray-500">Opmerkingen</label>
                        <p className="text-sm text-gray-700 mt-1">{record.notes}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {filteredArchiveRecords.length === 0 && (
                <div className="text-center py-8">
                  <Archive className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">
                    {archiveFilter === 'all' 
                      ? 'Geen gearchiveerde registraties' 
                      : `Geen ${archiveFilter === 'voltooid' ? 'voltooide' : 'uit-dienst'} registraties`}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!payoutTarget}
        onOpenChange={(open) => {
          if (!open && !payoutSaving) {
            setPayoutTarget(null)
            setPayoutDaysInput("")
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Saldo uitbetalen
              {payoutTarget
                ? ` — ${payoutTarget.crewMember?.firstName || ""} ${payoutTarget.crewMember?.lastName || ""}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          {payoutTarget && (() => {
            const maxDays = Number(payoutTarget.netSaldo ?? 0)
            const days = Number(String(payoutDaysInput).replace(",", "."))
            const safeDays = Number.isFinite(days) && days > 0 ? Math.min(days, maxDays) : 0
            const position = payoutTarget.crewMember?.position
            const dayRate = getOverwerkDayRateEur(position)
            const amount = calculateOverwerkAmount(position, safeDays, payoutBaseSalary)
            const monthLabel = formatMonthLabel(currentSalaryMonthKey())
            return (
              <div className="space-y-4">
                <p className="text-sm text-gray-600">
                  Er staan {formatStandBackSaldo(maxDays)} dagen vooruit. Die dagen gaan van het saldo af en op het loon van {monthLabel}.
                </p>
                <div>
                  <Label htmlFor="payout-days">Aantal dagen</Label>
                  <Input
                    id="payout-days"
                    type="number"
                    min="0.5"
                    max={maxDays}
                    step="0.5"
                    value={payoutDaysInput}
                    onChange={(e) => setPayoutDaysInput(e.target.value)}
                  />
                </div>
                <div className="rounded-md bg-emerald-50 border border-emerald-100 px-3 py-2 text-sm text-emerald-900">
                  <p>
                    Tarief: {dayRate != null ? `${formatEuro(dayRate)} per dag` : "basissalaris / 15 per dag"}
                    {position ? ` (${position})` : ""}
                  </p>
                  <p className="font-semibold mt-1">
                    {amount > 0
                      ? `${safeDays} dagen = ${formatEuro(amount)}`
                      : `${safeDays} dagen worden op het loon gezet`}
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    disabled={payoutSaving}
                    onClick={() => {
                      setPayoutTarget(null)
                      setPayoutDaysInput("")
                    }}
                  >
                    Annuleren
                  </Button>
                  <Button disabled={payoutSaving} onClick={() => void handlePayoutSaldo()}>
                    {payoutSaving ? "Bezig…" : "Uitbetalen"}
                  </Button>
                </div>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deductTarget}
        onOpenChange={(open) => {
          if (!open && !deductSaving) {
            setDeductTarget(null)
            setDeductDaysInput("")
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mindagen inhouden
              {deductTarget
                ? ` — ${deductTarget.crewMember?.firstName || ""} ${deductTarget.crewMember?.lastName || ""}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          {deductTarget && (() => {
            const maxDays = Math.abs(Number(deductTarget.netSaldo ?? 0))
            const days = Number(String(deductDaysInput).replace(",", "."))
            const safeDays = Number.isFinite(days) && days > 0 ? Math.min(days, maxDays) : 0
            const dayRate = deductBaseSalary > 0 ? deductBaseSalary / 15 : 0
            const amount = calculateMindagenDeductionAmount(deductBaseSalary, safeDays)
            const monthLabel = formatMonthLabel(currentSalaryMonthKey())
            return (
              <div className="space-y-4">
                <p className="text-sm text-gray-600">
                  Er staan {formatStandBackSaldo(-maxDays)} mindagen. Vul in hoeveel dagen je van het salaris van {monthLabel} afhaalt.
                </p>
                <div>
                  <Label htmlFor="deduct-days">Aantal dagen</Label>
                  <Input
                    id="deduct-days"
                    type="number"
                    min="0.5"
                    max={maxDays}
                    step="0.5"
                    value={deductDaysInput}
                    onChange={(e) => setDeductDaysInput(e.target.value)}
                  />
                </div>
                <div className="rounded-md bg-orange-50 border border-orange-100 px-3 py-2 text-sm text-orange-950">
                  {deductBaseSalary > 0 ? (
                    <>
                      <p>Basissalaris {formatEuro(deductBaseSalary)} / 15 = {formatEuro(dayRate)} per dag</p>
                      <p className="font-semibold mt-1">{safeDays} dagen = {formatEuro(amount)}</p>
                    </>
                  ) : (
                    <p>Geen basissalaris gevonden. Het bedrag kan niet worden berekend.</p>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    disabled={deductSaving}
                    onClick={() => {
                      setDeductTarget(null)
                      setDeductDaysInput("")
                    }}
                  >
                    Annuleren
                  </Button>
                  <Button disabled={deductSaving || amount <= 0} onClick={() => void handleDeductMindagen()}>
                    {deductSaving ? "Bezig…" : "Inhouden"}
                  </Button>
                </div>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}
