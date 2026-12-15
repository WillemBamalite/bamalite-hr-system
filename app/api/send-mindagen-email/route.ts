import { NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"
import { requireApiAccess } from "@/lib/api-security"
import { createServerSupabase } from "@/lib/supabase-server"
import { isTestMode, TEST_USER } from "@/lib/notifications/recipients"
import { computeMemberStandBackTotals } from "@/utils/stand-back-balance"

export const runtime = "nodejs"

const NAUTIC_EMAIL = "nautic@bamalite.com"
const WILLEM_EMAIL = "willem@bamalite.com"

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function isDutchOrBelgian(nationality: unknown) {
  const value = String(nationality || "").trim().toLowerCase()
  return ["nl", "nederlands", "nederland", "be", "belgisch", "belgie", "belgië"].includes(value)
}

function isOutOfService(status: unknown) {
  const value = String(status || "").trim().toLowerCase()
  return value === "uit-dienst" || value === "uit dienst"
}

function buildLetter(firstName: string, days: number, dutch: boolean) {
  const name = firstName.trim() || (dutch ? "collega" : "Kollege")
  const count = String(days)
  if (dutch) {
    const word = days === 1 ? "mindag" : "mindagen"
    const text = [
      `Beste ${name},`,
      "",
      `Uit onze administratie blijkt dat je nog ${count} ${word} open hebt staan.`,
      "",
      "Die dagen moeten worden ingehaald, of je kunt ervoor kiezen om ze in te houden van je salaris. Het moet wel opgelost worden.",
      "",
      "Heb je vragen over de registratie, neem dan contact met ons op. Dan leggen we uit waar de mindagen vandaan komen.",
      "",
      "Met vriendelijke groet,",
      "",
      "Willem van der Bent",
    ].join("\n")
    return { subject: "Mindagen", text }
  }

  const word = days === 1 ? "Minustag" : "Minustage"
  const text = [
    `Guten Tag ${name},`,
    "",
    `Aus unserer Verwaltung geht hervor, dass Sie noch ${count} ${word} offen haben.`,
    "",
    "Diese Tage müssen nachgeholt werden, oder Sie können sich dafür entscheiden, sie vom Gehalt einbehalten zu lassen. Es muss aber geklärt werden.",
    "",
    "Wenn Sie Fragen zur Erfassung haben, nehmen Sie bitte Kontakt mit uns auf. Dann erklären wir, woher die Minustage kommen.",
    "",
    "Mit freundlichen Grüßen,",
    "",
    "Willem van der Bent",
  ].join("\n")
  return { subject: "Minustage", text }
}

function textToHtml(text: string) {
  const blocks = text.split(/\n{2,}/)
  return `<div style="font-family:Arial,sans-serif; max-width:640px; margin:0 auto; padding:20px; color:#111827; font-size:15px; line-height:1.5;">${blocks
    .map((block) => `<p style="margin:0 0 14px 0;">${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("")}</div>`
}

export async function POST(request: NextRequest) {
  try {
    const accessError = await requireApiAccess(request, "authenticated")
    if (accessError) return accessError

    const body = await request.json().catch(() => ({}))
    const crewIds = [...new Set((Array.isArray(body?.crewIds) ? body.crewIds : []).map((id: unknown) => String(id || "").trim()).filter(Boolean))]
    if (crewIds.length === 0) {
      return NextResponse.json({ success: false, error: "Kies minstens één persoon." }, { status: 400 })
    }

    const gmailUser = process.env.GMAIL_USER?.trim()
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "")
    if (!gmailUser || !gmailAppPassword) {
      return NextResponse.json({ success: false, error: "Gmail is niet ingesteld." }, { status: 500 })
    }

    const supabase = createServerSupabase()
    const [{ data: crewRows, error: crewError }, { data: recordRows, error: recordError }] = await Promise.all([
      supabase.from("crew").select("id, first_name, last_name, email, nationality, status").in("id", crewIds),
      supabase.from("stand_back_records").select("*").in("crew_member_id", crewIds),
    ])
    if (crewError) throw new Error(crewError.message)
    if (recordError) throw new Error(recordError.message)

    const recordsByCrew = new Map<string, any[]>()
    for (const record of recordRows || []) {
      const status = String(record.stand_back_status || "")
      if (status !== "openstaand" && status !== "voltooid") continue
      if (String(record.description || "").includes("[UIT DIENST")) continue
      const list = recordsByCrew.get(record.crew_member_id) || []
      list.push(record)
      recordsByCrew.set(record.crew_member_id, list)
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: gmailUser, pass: gmailAppPassword },
    })

    const sent: string[] = []
    const skipped: Array<{ name: string; reason: string }> = []
    const testMode = isTestMode()

    for (const crewId of crewIds) {
      const member = (crewRows || []).find((row) => row.id === crewId)
      const name = `${member?.first_name || ""} ${member?.last_name || ""}`.trim() || crewId
      if (!member) {
        skipped.push({ name, reason: "Niet gevonden" })
        continue
      }
      if (isOutOfService(member.status)) {
        skipped.push({ name, reason: "Uit dienst" })
        continue
      }
      const email = String(member.email || "").trim()
      if (!email) {
        skipped.push({ name, reason: "Geen e-mailadres" })
        continue
      }
      const totals = computeMemberStandBackTotals(recordsByCrew.get(crewId) || [])
      const days = (totals.netSaldo ?? 0) < 0 ? Math.abs(totals.netSaldo) : 0
      if (days <= 0) {
        skipped.push({ name, reason: "Geen open mindagen" })
        continue
      }

      const dutch = isDutchOrBelgian(member.nationality)
      const letter = buildLetter(String(member.first_name || ""), days, dutch)
      const to = testMode ? TEST_USER : email
      const cc = !testMode && email.toLowerCase() !== NAUTIC_EMAIL ? NAUTIC_EMAIL : undefined

      await transporter.sendMail({
        from: `"Willem van der Bent" <${gmailUser}>`,
        to,
        cc,
        replyTo: WILLEM_EMAIL,
        subject: letter.subject,
        text: letter.text,
        html: textToHtml(letter.text),
      })
      sent.push(name)
    }

    return NextResponse.json({ success: true, sent, skipped, copyTo: testMode ? null : NAUTIC_EMAIL })
  } catch (error) {
    console.error("send-mindagen-email:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "E-mail versturen mislukt" },
      { status: 500 }
    )
  }
}
