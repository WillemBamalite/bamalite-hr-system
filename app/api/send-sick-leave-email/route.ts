import { NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"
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
    console.log("📧 [send-sick-leave-email] API route aangeroepen")
    const body = await request.json().catch(() => ({}))
    const kind = body?.kind === "recovered" ? "recovered" : body?.kind === "registered" ? "registered" : ""
    const name = String(body?.name || "").trim()
    const company = String(body?.company || "").trim()
    const date = formatGermanDate(String(body?.date || ""))
    const waitingForAttest = Boolean(body?.waitingForAttest)

    console.log("📧 [send-sick-leave-email] Request:", { kind, name, company, date, waitingForAttest })

    if (!kind || !name || !date) {
      return NextResponse.json(
        { success: false, error: "Type, naam en datum zijn verplicht." },
        { status: 400 }
      )
    }

    const gmailUser = process.env.GMAIL_USER?.trim()
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim().replace(/\s+/g, "")
    console.log("📧 [send-sick-leave-email] Gmail user:", gmailUser ? `${gmailUser.substring(0, 3)}***` : "NIET INGESTELD")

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
    const attestLine = !isRecovered && waitingForAttest ? "Wir warten noch auf das Attest." : ""

    const rows = [
      ["Name", name],
      company ? ["Firma", company] : null,
      [dateLabel, date],
    ].filter((row): row is [string, string] => Array.isArray(row))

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
        ${attestLine ? `<p style="margin:16px 0 0 0;">${escapeHtml(attestLine)}</p>` : ""}
        <p style="margin-top:20px; color:#6b7280; font-size:12px;">
          Diese Nachricht wurde automatisch von Bamalite HR gesendet.
        </p>
      </div>
    `

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: gmailUser, pass: gmailAppPassword },
    })

    console.log("📧 [send-sick-leave-email] Verifieer transporter verbinding...")
    await transporter.verify()
    console.log("📧 [send-sick-leave-email] ✅ Transporter verbinding succesvol")

    const recipients = getSickLeaveEmailRecipients()
    const results: Array<{ recipient: string; success: boolean; messageId?: string; error?: string }> = []

    for (const recipient of recipients) {
      try {
        console.log("📧 [send-sick-leave-email] Verstuur naar:", recipient)
        const info = await transporter.sendMail({
          from: gmailUser,
          replyTo: gmailUser,
          to: recipient,
          subject,
          html,
          text,
        })
        console.log("📧 [send-sick-leave-email] ✅ Verstuurd naar", recipient, info.messageId, info.response)
        results.push({ recipient, success: true, messageId: info.messageId })
      } catch (sendError) {
        const message = sendError instanceof Error ? sendError.message : String(sendError)
        console.error("📧 [send-sick-leave-email] ❌ Mislukt naar", recipient, message)
        results.push({ recipient, success: false, error: message })
      }
    }

    const failed = results.filter((result) => !result.success)
    if (failed.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Niet verstuurd naar ${failed.map((result) => result.recipient).join(", ")}`,
          results,
        },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true, recipients, results })
  } catch (error) {
    console.error("📧 [send-sick-leave-email] ❌ Fout bij versturen e-mail:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "E-mail versturen mislukt" },
      { status: 500 }
    )
  }
}
