import { NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"
import { requireApiAccess } from "@/lib/api-security"
import { getSickLeaveEmailRecipients } from "@/lib/notifications/recipients"

export const runtime = "nodejs"

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function formatGermanDate(value: string) {
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(value || "").trim()
  return `${match[3]}.${match[2]}.${match[1]}`
}

export async function POST(request: NextRequest) {
  try {
    const accessError = await requireApiAccess(request, "authenticated")
    if (accessError) return accessError

    const body = await request.json().catch(() => ({}))
    const kind = body?.kind === "recovered" ? "recovered" : body?.kind === "registered" ? "registered" : ""
    const name = String(body?.name || "").trim()
    const company = String(body?.company || "").trim()
    const date = formatGermanDate(String(body?.date || ""))
    const waitingForAttest = Boolean(body?.waitingForAttest)

    if (!kind || !name || !date) {
      return NextResponse.json(
        { success: false, error: "Type, naam en datum zijn verplicht." },
        { status: 400 }
      )
    }

    const gmailUser = process.env.GMAIL_USER?.trim()
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "")
    if (!gmailUser || !gmailAppPassword) {
      return NextResponse.json(
        { success: false, error: "Gmail is niet ingesteld." },
        { status: 500 }
      )
    }

    const isRecovered = kind === "recovered"
    const subject = isRecovered ? `Wieder an Bord: ${name}` : `Krankmeldung: ${name}`
    const intro = isRecovered
      ? `${name} wurde wieder gesund gemeldet.`
      : `${name} wurde krankgemeldet.`
    const dateLabel = isRecovered ? "Wieder an Bord ab" : "Krank ab"

    const rows = [
      ["Name", name],
      company ? ["Firma", company] : null,
      [dateLabel, date],
    ].filter((row): row is [string, string] => Array.isArray(row))

    const attestLine = !isRecovered && waitingForAttest ? "Wir warten noch auf das Attest." : ""

    const text = [
      "Guten Tag,",
      "",
      intro,
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      ...(attestLine ? ["", attestLine] : []),
      "",
      "Diese Nachricht wurde automatisch von Bamalite HR gesendet.",
    ].join("\n")

    const htmlRows = rows
      .map(
        ([label, value]) => `
          <tr>
            <td style="padding:4px 16px 4px 0; color:#4b5563; vertical-align:top;">${escapeHtml(label)}</td>
            <td style="padding:4px 0; color:#111827; font-weight:600;">${escapeHtml(value)}</td>
          </tr>
        `
      )
      .join("")

    const html = `
      <div style="font-family:Arial,sans-serif; max-width:640px; margin:0 auto; padding:20px; color:#111827;">
        <p style="margin:0 0 12px 0;">Guten Tag,</p>
        <p style="margin:0 0 16px 0;">${escapeHtml(intro)}</p>
        <table style="border-collapse:collapse;">${htmlRows}</table>
        ${
          attestLine
            ? `<p style="margin:16px 0 0 0;">${escapeHtml(attestLine)}</p>`
            : ""
        }
        <p style="margin-top:20px; color:#6b7280; font-size:12px;">
          Diese Nachricht wurde automatisch von Bamalite HR gesendet.
        </p>
      </div>
    `

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: gmailUser, pass: gmailAppPassword },
    })

    const recipients = getSickLeaveEmailRecipients()
    await transporter.sendMail({
      from: `"Bemanningslijst" <${gmailUser}>`,
      to: recipients,
      subject,
      html,
      text,
    })

    return NextResponse.json({ success: true, recipients })
  } catch (error) {
    console.error("send-sick-leave-email:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "E-mail versturen mislukt" },
      { status: 500 }
    )
  }
}
