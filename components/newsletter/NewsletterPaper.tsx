"use client"

import { format } from "date-fns"
import { nl } from "date-fns/locale"
import { figuresMonthLabel, parseFlexibleDate, type NewsletterEvents } from "@/utils/newsletter-events"
import { positionLabel } from "@/utils/position-label"
import {
  emptyRubricPhotos,
  emptySpotlight,
  OPS_CATEGORIES,
  type NewsletterChart,
  type NewsletterContent,
  type OpsCategory,
  type RubricPhotoKey,
  type SpotlightContent,
  type WorkshopEntry,
  type OfficeNote,
} from "@/utils/newsletter-content"

type Props = {
  month: Date
  events: NewsletterEvents
  content: NewsletterContent
  crew: any[]
  ships: any[]
}

const OPS_ORDER: OpsCategory[] = ["klasse", "werf", "biq", "vetting", "inspectie"]

function SpotlightStory({
  kind,
  item,
  crew,
  ships,
}: {
  kind: "ship" | "crew"
  item: SpotlightContent
  crew: any[]
  ships: any[]
}) {
  const listedName = kind === "ship" ? shipNameOf(ships, item.shipId) : crewNameOf(crew, item.crewId)
  const name = (item.customName || "").trim() || listedName
  const member = kind === "crew" ? (crew || []).find((person) => String(person.id) === item.crewId) : null
  const role = kind === "crew"
    ? positionLabel(
        {
          first_name: member?.first_name,
          last_name: member?.last_name,
          name,
          position: item.functie || member?.position || "",
        },
      )
    : ""
  const photos = (item.photos?.length ? item.photos : item.photoDataUrl ? [item.photoDataUrl] : []).filter(Boolean)
  const visible = [item.intro, role, kind === "ship" ? item.special : "", item.fact, item.quote, name, ...photos]
    .some((value) => String(value || "").trim())
  if (!visible) return null

  return (
    <section className={`np-spot ${photos.length ? "" : "no-photo"}`}>
      <div className="np-spot-copy">
        <div className="np-rubric">{kind === "ship" ? "Schip in de spotlight" : "Collega in de spotlight"}</div>
        <h2 className="np-display np-spot-name">{name || "In de spotlight"}</h2>
        {role ? <div className="np-spot-role">{role}</div> : null}
        {item.intro.trim() ? <p>{item.intro.trim()}</p> : null}
        {kind === "ship" && item.special.trim() ? (
          <p>
            <span className="np-label">Wat dit schip bijzonder maakt</span>
            {item.special.trim()}
          </p>
        ) : null}
        {item.fact.trim() ? (
          <p>
            <span className="np-label">Leuk weetje</span>
            {item.fact.trim()}
          </p>
        ) : null}
        {item.quote.trim() ? <blockquote className="np-quote">{item.quote.trim()}</blockquote> : null}
      </div>
      {photos.length ? (
        <div className="np-spot-photos">
          {photos.map((src, index) => (
            <figure key={`${index}-${src.slice(0, 24)}`} className="np-spot-photo">
              <img src={src} alt={name || "Spotlight"} />
            </figure>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function shipNameOf(ships: any[], shipId: string) {
  const ship = (ships || []).find((item) => String(item.id) === shipId)
  return ship ? String(ship.name || "").trim() : ""
}

function crewNameOf(crew: any[], crewId: string) {
  const member = (crew || []).find((item) => String(item.id) === crewId)
  if (!member) return ""
  return `${member.first_name || ""} ${member.last_name || ""}`.trim()
}

function chartPoints(chart: NewsletterChart) {
  return chart.points
    .map((point) => ({
      label: point.label.trim(),
      value: Number(String(point.value).replace("%", "").replace(",", ".").trim()),
    }))
    .filter((point) => point.label && Number.isFinite(point.value))
}

function FleetChart({ chart }: { chart: NewsletterChart }) {
  const points = chartPoints(chart)
  if (!chart.title.trim() || points.length === 0) return null

  const max = Math.max(...points.map((point) => point.value), 1)
  const width = 680
  const height = 176
  const padX = 16
  const padTop = 16
  const padBottom = 42
  const innerW = width - padX * 2
  const innerH = height - padTop - padBottom

  if (chart.type === "line") {
    const step = points.length === 1 ? 0 : innerW / (points.length - 1)
    const coords = points.map((point, index) => ({
      ...point,
      x: padX + index * step,
      y: padTop + innerH - (Math.max(point.value, 0) / max) * innerH,
    }))
    const path = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ")
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="np-chart-svg" role="img" aria-label={chart.title}>
        <line x1={padX} y1={padTop + innerH} x2={width - padX} y2={padTop + innerH} className="np-chart-base" />
        <path d={path} className="np-chart-line" />
        {coords.map((point) => (
          <g key={`${point.label}-${point.x}`}>
            <circle cx={point.x} cy={point.y} r="3.5" className="np-chart-dot" />
            <text x={point.x} y={point.y - 8} textAnchor="middle" className="np-chart-value">
              {point.value}
            </text>
            <text x={point.x} y={height - 16} textAnchor="middle" className="np-chart-label">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
    )
  }

  const gap = 14
  const barWidth = Math.min(42, (innerW - gap * Math.max(points.length - 1, 0)) / points.length)
  const total = barWidth * points.length + gap * Math.max(points.length - 1, 0)
  const start = padX + (innerW - total) / 2

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="np-chart-svg" role="img" aria-label={chart.title}>
      <line x1={padX} y1={padTop + innerH} x2={width - padX} y2={padTop + innerH} className="np-chart-base" />
      {points.map((point, index) => {
        const barHeight = (Math.max(point.value, 0) / max) * innerH
        const x = start + index * (barWidth + gap)
        const y = padTop + innerH - barHeight
        return (
          <g key={`${point.label}-${index}`}>
            <rect x={x} y={y} width={barWidth} height={Math.max(barHeight, 0)} className="np-chart-bar" />
            <text x={x + barWidth / 2} y={Math.max(y - 6, 12)} textAnchor="middle" className="np-chart-value">
              {point.value}
            </text>
            <text x={x + barWidth / 2} y={height - 16} textAnchor="middle" className="np-chart-label">
              {point.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function workshopDate(value: string) {
  const parsed = parseFlexibleDate(value)
  if (!parsed) return value.trim()
  return format(parsed, "dd-MM-yyyy")
}

function workshopDayMonth(value: string) {
  const raw = value.trim()
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[3]}-${iso[2]}`
  const dutch = raw.match(/^(\d{1,2})-(\d{1,2})(?:-\d{4})?$/)
  if (dutch) {
    return `${dutch[1].padStart(2, "0")}-${dutch[2].padStart(2, "0")}`
  }
  const parsed = parseFlexibleDate(raw)
  if (!parsed) return raw
  return format(parsed, "dd-MM")
}

function filledNotes(items: OfficeNote[] | undefined) {
  return (items || []).filter((item) => item.title.trim() || item.text.trim())
}

function filledWorkshop(items: WorkshopEntry[] | undefined) {
  return (items || []).filter((item) => item.name.trim())
}

function PhotoAside({
  photo,
  alt,
  className,
  children,
}: {
  photo: string
  alt: string
  className: string
  children: React.ReactNode
}) {
  if (!photo) return <section className={className}>{children}</section>
  return (
    <section className={`${className} np-with-photo`}>
      <div>{children}</div>
      <img className="np-rubric-photo" src={photo} alt={alt} />
    </section>
  )
}

function ManualOfficePaper({
  rubric,
  meta,
  logoSrc,
  logoAlt,
  joining,
  birthdays,
  anniversaries,
  notes,
  photo = "",
  logoClass = "",
}: {
  rubric: string
  meta: string
  logoSrc: string
  logoAlt: string
  joining: WorkshopEntry[]
  birthdays: WorkshopEntry[]
  anniversaries: WorkshopEntry[]
  notes: OfficeNote[]
  photo?: string
  logoClass?: string
}) {
  return (
    <PhotoAside photo={photo.trim()} alt={rubric} className="np-block">
      <div className="np-workshop-head">
        <div>
          <div className="np-rubric">{rubric}</div>
          <div className="np-meta">{meta}</div>
        </div>
        <img src={logoSrc} alt={logoAlt} className={`np-workshop-logo${logoClass ? ` ${logoClass}` : ""}`} />
      </div>
      {joining.length > 0 ? (
        <div className="np-block">
          <span className="np-label">Nieuw in dienst</span>
          {joining.map((person) => (
            <div key={person.id} className="np-person">
              <div className="np-person-name">{person.name}</div>
              <div className="np-person-meta">
                {[person.role, person.date ? `in dienst vanaf ${workshopDate(person.date)}` : ""].filter(Boolean).join(" • ")}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {birthdays.length > 0 ? (
        <div className="np-block">
          <span className="np-label">Verjaardagen</span>
          {birthdays.map((person) => (
            <div key={person.id} className="np-person">
              <div className="np-person-name">{person.name}</div>
              {person.date ? <div className="np-person-meta">jarig op {workshopDayMonth(person.date)}</div> : null}
            </div>
          ))}
        </div>
      ) : null}
      {anniversaries.length > 0 ? (
        <div className="np-block">
          <span className="np-label">Dienstjubilea</span>
          {anniversaries.map((person) => (
            <div key={person.id} className="np-person">
              <div className="np-person-name">
                {person.years.trim() ? `${person.years.trim()} jaar — ` : ""}
                {person.name}
              </div>
              <div className="np-person-meta">
                {[person.role, person.date ? workshopDate(person.date) : ""].filter(Boolean).join(" • ")}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className="np-updates">
          <span className="np-label">Berichten</span>
          {notes.map((note) => (
            <article key={note.id} className="np-update">
              {note.title.trim() ? <h3 className="np-display np-update-title">{note.title.trim()}</h3> : null}
              {note.text.trim() ? <p className="np-plain">{note.text.trim()}</p> : null}
            </article>
          ))}
        </div>
      ) : null}
    </PhotoAside>
  )
}

function agendaParts(date: string) {
  if (!date) return null
  const parsed = parseFlexibleDate(date)
  if (!parsed) return null
  return {
    day: format(parsed, "dd", { locale: nl }),
    month: format(parsed, "MMM", { locale: nl }).replace(".", ""),
  }
}

function DecemberGarland() {
  return (
    <svg className="np-garland" aria-hidden="true">
      <defs>
        <pattern id="np-december-garland" width="148" height="32" patternUnits="userSpaceOnUse">
          <polygon points="18,3 24,13 12,13" fill="#10243f" />
          <polygon points="18,9 26,19 10,19" fill="#10243f" />
          <polygon points="18,15 28,28 8,28" fill="#10243f" />
          <rect x="16.2" y="28" width="3.6" height="3.4" fill="#9c7c45" />
          <g fill="none" stroke="#9c7c45" strokeWidth="1.2" strokeLinecap="round">
            <line x1="50" y1="7" x2="50" y2="25" />
            <line x1="41" y1="16" x2="59" y2="16" />
            <line x1="43.6" y1="9.6" x2="56.4" y2="22.4" />
            <line x1="43.6" y1="22.4" x2="56.4" y2="9.6" />
          </g>
          <circle cx="50" cy="16" r="1.35" fill="#9c7c45" />
          <polygon points="82,6 84.4,12.6 91.4,12.6 85.7,16.7 88,23.4 82,19.3 76,23.4 78.3,16.7 72.6,12.6 79.6,12.6" fill="#8e2432" />
          <g fill="none" stroke="#10243f" strokeWidth="1.1" strokeLinecap="round">
            <line x1="110" y1="8" x2="110" y2="24" />
            <line x1="102" y1="16" x2="118" y2="16" />
            <line x1="104.4" y1="10.4" x2="115.6" y2="21.6" />
            <line x1="104.4" y1="21.6" x2="115.6" y2="10.4" />
          </g>
          <polygon points="136,5 141,14 131,14" fill="#9c7c45" />
          <polygon points="136,10 143,20 129,20" fill="#9c7c45" />
          <polygon points="136,15 145,28 127,28" fill="#9c7c45" />
          <rect x="134.3" y="28" width="3.4" height="3.4" fill="#10243f" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#np-december-garland)" />
    </svg>
  )
}

export function NewsletterPaper({ month, events, content, crew, ships }: Props) {
  const monthTitle = format(month, "MMMM yyyy", { locale: nl })
  const monthTitleCap = monthTitle.charAt(0).toUpperCase() + monthTitle.slice(1)
  const edition = String(month.getMonth() + 1).padStart(2, "0")
  const year = month.getFullYear()

  const kpis = content.kpis.filter((item) => item.value.trim() || item.title.trim())
  const crewSpotlight = content.crewSpotlight || emptySpotlight("crew")
  const rubricPhotos = { ...emptyRubricPhotos(), ...(content.rubricPhotos || {}) }
  const rubricPhoto = (key: RubricPhotoKey) => String(rubricPhotos[key] || "").trim()
  const opsItems = OPS_ORDER.filter((category) => category !== "vetting").flatMap((category) =>
    content.opsItems.filter((item) => item.category === category && (item.shipId || item.period.trim() || item.note.trim())),
  )
  const showChart = (chartPoints(content.chart).length > 0 && Boolean(content.chart.title.trim())) || Boolean(rubricPhoto("chart"))
  const showSafety = Boolean(content.safety.title.trim() || content.safety.text.trim() || content.safety.photoDataUrl)
  const lesson = content.lesson || { title: "", text: "", incidentId: "", incidentLabel: "" }
  const showLesson = Boolean(lesson.title.trim() || lesson.text.trim() || rubricPhoto("lesson"))
  const photos = content.photos.filter((photo) => photo.imageDataUrl)
  const feature = photos[0]
  const gallery = photos.slice(1)
  const agenda = [...content.agenda]
    .filter((item) => item.date || item.title.trim() || item.note.trim() || item.shipId)
    .sort((a, b) => {
      if (a.date && b.date) return a.date.localeCompare(b.date)
      if (a.date) return -1
      if (b.date) return 1
      return 0
    })
  const workshopBirthdays = filledWorkshop(content.workshopBirthdays)
  const workshopJoining = filledWorkshop(content.workshopJoining)
  const workshopAnniversaries = filledWorkshop(content.workshopAnniversaries)
  const workshopNotes = filledNotes(content.workshopNotes)
  const showWorkshop = Boolean(
    workshopBirthdays.length || workshopJoining.length || workshopAnniversaries.length || workshopNotes.length || rubricPhoto("workshop"),
  )
  const hiddenPeople = new Set(content.hiddenPeople || [])
  const joining = events.joining.filter((person) => !hiddenPeople.has(person.id))
  const birthdays = events.birthdays.filter((person) => !hiddenPeople.has(person.id))
  const anniversaries = events.anniversaries.filter((person) => !hiddenPeople.has(person.id))
  const showOffice = Boolean(content.officeUpdates.trim() || content.officeClosing.trim() || rubricPhoto("office"))
  const showPeople = joining.length > 0 || birthdays.length > 0 || anniversaries.length > 0 || Boolean(rubricPhoto("joining") || rubricPhoto("birthdays") || rubricPhoto("anniversaries"))
  const showFleet = Boolean(content.opsUpdate.trim()) || opsItems.length > 0 || showChart || showSafety || Boolean(rubricPhoto("ops"))
  const showFromShips = photos.length > 0 || agenda.length > 0 || showOffice || Boolean(rubricPhoto("agenda"))
  const birthdayColumns = birthdays.length >= 9 ? 3 : birthdays.length >= 4 ? 2 : 1
  const isDecember = month.getMonth() === 11

  const css = `
    .newsletter-print-root { display: none; }
    .newsletter-print-root.is-preview { display: block; }
    .np-sheet {
      color: #1c1915;
      font-family: var(--font-news-sans), "Segoe UI", sans-serif;
      font-size: 10.5pt;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .np-sheet * { box-sizing: border-box; }
    .np-display { font-family: var(--font-news-display), Georgia, "Palatino Linotype", serif; }
    .np-mast { padding-bottom: 2.5mm; margin-bottom: 5mm; border-bottom: 3.5px solid #10243f; }
    .np-mast-top { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; }
    .np-brand { display: flex; align-items: center; gap: 4.5mm; }
    .np-logo {
      width: 28mm; height: 28mm; border-radius: 999px; object-fit: cover; display: block;
      border: 0; background: transparent;
    }
    .np-workshop-head { display: flex; align-items: center; justify-content: space-between; gap: 4mm; margin-bottom: 2.5mm; }
    .np-workshop-logo { height: 16mm; width: auto; max-width: 68mm; object-fit: contain; display: block; }
    .np-workshop-logo.round { height: 24mm; width: 24mm; max-width: 24mm; }
    .np-brand-kicker {
      font-size: 11pt; letter-spacing: 0.32em; color: #9c7c45; font-weight: 700;
    }
    .np-brand-title {
      font-family: var(--font-news-display), Georgia, serif;
      font-size: 36pt; line-height: 0.9; letter-spacing: 0.01em; color: #10243f; font-weight: 700;
    }
    .np-brand-month { margin-top: 1.5mm; font-size: 13pt; color: #10243f; font-weight: 600; }
    .np-edition { text-align: right; color: #10243f; }
    .np-edition-label { font-size: 9pt; letter-spacing: 0.2em; color: #9c7c45; font-weight: 700; }
    .np-edition-num {
      font-family: var(--font-news-display), Georgia, serif;
      font-size: 28pt; line-height: 0.9; font-weight: 700;
    }
    .np-edition-year { font-size: 11pt; letter-spacing: 0.14em; font-weight: 700; }
    .np-garland { display: block; width: 100%; height: 8.5mm; margin: 0 0 3.5mm; }
    .np-sheet.is-december .np-mast { border-bottom: 2.2mm solid #8e2432; }
    .np-rule { border: 0; border-top: 1px solid #d9d1c3; margin: 4.5mm 0 3.5mm; }
    .np-part {
      display: flex; align-items: center; gap: 3mm; margin: 5mm 0 3mm;
      break-after: avoid; page-break-after: avoid;
      font-size: 12pt; letter-spacing: 0.12em; text-transform: uppercase; color: #9c7c45; font-weight: 700; line-height: 1.25;
    }
    .np-part:before, .np-part:after { content: ""; flex: 1; height: 1px; background: #d9d1c3; }
    .np-rubric {
      margin: 0 0 1.5mm; font-size: 12pt; letter-spacing: 0.1em; text-transform: uppercase; line-height: 1.25;
      color: #9c7c45; font-weight: 700; break-after: avoid; page-break-after: avoid;
    }
    .np-blurb {
      margin: 0 0 2.5mm; font-family: var(--font-news-display), Georgia, serif;
      font-style: italic; font-size: 11pt; line-height: 1.4; color: #10243f;
    }
    .np-h { margin: 0 0 2mm; font-size: 16pt; line-height: 1.15; color: #10243f; font-weight: 700; }
    .np-lead {
      margin: 0 0 4.5mm; font-family: var(--font-news-display), Georgia, serif;
      font-size: 12.5pt; line-height: 1.55; color: #1c1915;
    }
    .np-with-photo {
      display: grid; grid-template-columns: 1.45fr 0.7fr; gap: 5mm; align-items: start;
    }
    .np-lead-wrap { margin: 0 0 4.5mm; }
    .np-lead-wrap .np-lead { margin: 0; }
    .np-rubric-photo {
      width: 100%; max-height: 62mm; object-fit: contain; background: #f6f3ec; display: block;
    }
    .np-block { margin: 0 0 4.5mm; }
    .np-sheet > .np-block + .np-block:not(.np-chart),
    .np-sheet > .np-spot + .np-spot,
    .np-sheet > .np-spot + .np-block:not(.np-chart),
    .np-sheet > .np-block + .np-spot,
    .np-sheet > .np-lead + .np-spot,
    .np-sheet > .np-lead-wrap + .np-spot,
    .np-sheet > .np-mast + .np-spot,
    .np-sheet > .np-safety + .np-block:not(.np-chart),
    .np-sheet > .np-safety + .np-spot {
      margin-top: 1.5mm;
      padding-top: 4mm;
      border-top: 1px solid #d9d1c3;
    }
    .np-keep, .np-person, .np-bday, .np-jubilee, .np-ops, .np-agenda, .np-kpi, figure {
      break-inside: avoid; page-break-inside: avoid;
    }
    .np-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; margin-bottom: 5mm; }
    .np-kpi { padding-top: 1mm; border-top: 2px solid #9c7c45; }
    .np-kpi-value {
      font-family: var(--font-news-display), Georgia, serif;
      font-size: 26pt; line-height: 1; color: #10243f; font-weight: 700;
    }
    .np-kpi-title { margin-top: 1mm; font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; color: #10243f; }
    .np-kpi-note { margin-top: 0.6mm; font-size: 9pt; color: #5c6570; }
    .np-spot {
      display: grid; grid-template-columns: 1.4fr 0.8fr; gap: 5mm; margin-bottom: 5mm; align-items: start;
      break-inside: avoid; page-break-inside: avoid;
    }
    .np-spot.no-photo { grid-template-columns: 1fr; }
    .np-spot-photos { display: flex; flex-direction: column; gap: 2.5mm; }
    .np-spot-name { font-size: 20pt; margin: 0 0 1.5mm; color: #10243f; line-height: 1.05; }
    .np-spot-role { margin: -0.5mm 0 2mm; font-size: 9pt; letter-spacing: 0.12em; text-transform: uppercase; color: #5c6570; }
    .np-spot p { margin: 0 0 2mm; }
    .np-label { display: block; margin-bottom: 1mm; font-size: 12pt; letter-spacing: 0.08em; text-transform: uppercase; color: #9c7c45; font-weight: 700; line-height: 1.25; }
    .np-quote {
      margin: 2mm 0 0; padding: 0 0 0 3.5mm; border-left: 2px solid #9c7c45;
      font-family: var(--font-news-display), Georgia, serif; font-style: italic; font-size: 12pt; line-height: 1.4; color: #10243f;
    }
    .np-spot-photo { margin: 0; }
    .np-feature img, .np-safety img { width: 100%; display: block; object-fit: contain; background: #f6f3ec; }
    .np-spot-photo img { width: 100%; height: auto; display: block; }
    .np-cols-2 { columns: 2; column-gap: 7mm; }
    .np-person { break-inside: avoid; margin: 0 0 2.2mm; }
    .np-person-name { font-weight: 700; color: #10243f; }
    .np-person-meta { color: #3d4a5c; font-size: 10pt; }
    .np-bdays { column-gap: 6mm; margin-top: 1mm; }
    .np-bday { display: flex; gap: 2.5mm; margin: 0 0 1.1mm; font-size: 10pt; }
    .np-bday-date { width: 16mm; flex: none; font-weight: 700; color: #10243f; font-variant-numeric: tabular-nums; text-transform: lowercase; }
    .np-jubilees { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; }
    .np-jubilee {
      display: flex; gap: 3mm; align-items: center; border-top: 1px solid #d9d1c3; padding-top: 2mm;
    }
    .np-years { min-width: 16mm; color: #10243f; }
    .np-years strong {
      display: block; font-family: var(--font-news-display), Georgia, serif; font-size: 22pt; line-height: 0.9;
    }
    .np-years span { font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: #9c7c45; }
    .np-jubilee h3 { margin: 0; font-family: var(--font-news-sans), "Segoe UI", sans-serif; font-size: 11pt; font-weight: 700; }
    .np-jubilee p { margin: 0; color: #3d4a5c; font-size: 9.5pt; }
    .np-ops-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm 5mm; }
    .np-ops { border-top: 1px solid #d9d1c3; padding-top: 1.6mm; }
    .np-ops-ship { font-size: 12pt; font-weight: 700; color: #10243f; text-transform: uppercase; letter-spacing: 0.04em; line-height: 1.25; }
    .np-ops-meta { font-size: 12pt; letter-spacing: 0.08em; text-transform: uppercase; color: #9c7c45; font-weight: 700; line-height: 1.25; }
    .np-ops p, .np-plain { margin: 0.8mm 0 0; }
    .np-updates { margin-top: 1mm; }
    .np-update { break-inside: avoid; page-break-inside: avoid; margin: 0 0 3.2mm; }
    .np-update + .np-update { border-top: 1px solid #d9d1c3; padding-top: 2.4mm; }
    .np-update-title { margin: 0; font-size: 14pt; line-height: 1.15; color: #10243f; font-weight: 700; }
    .np-chart { background: #f7f4ee; border-top: 2px solid #9c7c45; padding: 3mm 3mm 2mm; }
    .np-chart-note { margin: 1.5mm 1mm 0; color: #3d4a5c; font-size: 10.5pt; line-height: 1.45; white-space: pre-wrap; }
    .np-chart-svg { width: 100%; height: auto; display: block; }
    .np-chart-base { stroke: #d9d1c3; stroke-width: 1; }
    .np-chart-bar { fill: #10243f; }
    .np-chart-line { fill: none; stroke: #10243f; stroke-width: 1.6; }
    .np-chart-dot { fill: #9c7c45; }
    .np-chart-value, .np-chart-label { font-family: var(--font-news-sans), "Segoe UI", sans-serif; fill: #10243f; }
    .np-chart-value { font-size: 10px; font-weight: 700; }
    .np-chart-label { font-size: 10px; fill: #3d4a5c; }
    .np-safety {
      display: grid; grid-template-columns: 1.3fr 0.7fr; gap: 4mm; background: #10243f; color: white;
      padding: 4mm; break-inside: avoid; page-break-inside: avoid;
    }
    .np-safety.no-photo { grid-template-columns: 1fr; }
    .np-safety .np-rubric { color: #d4bc86; }
    .np-safety .np-h, .np-safety p { color: white; }
    .np-safety p { margin: 0; font-size: 11pt; line-height: 1.45; }
    .np-safety img { max-height: 48mm; background: #0c1c33; }
    .np-lesson {
      padding: 3.5mm 4mm; background: #f7f4ee; border-left: 3px solid #9c7c45;
      break-inside: avoid; page-break-inside: avoid;
    }
    .np-lesson-ref { margin: 2mm 0 0; font-size: 9.5pt; color: #3d4a5c; }
    .np-feature { margin: 0 0 3mm; }
    .np-feature img { max-height: 92mm; }
    .np-feature-kicker { margin-top: 2mm; }
    .np-caption { margin: 1mm 0 0; font-family: var(--font-news-display), Georgia, serif; font-style: italic; font-size: 12pt; }
    .np-meta { margin: 0.4mm 0 0; font-size: 9pt; letter-spacing: 0.08em; text-transform: uppercase; color: #5c6570; }
    .np-gallery { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 3mm; }
    .np-gallery.two { grid-template-columns: 1fr 1fr; }
    .np-gallery.one { grid-template-columns: 1fr; }
    .np-gallery figure { margin: 0; }
    .np-gallery img { width: 100%; height: 38mm; object-fit: contain; background: #f6f3ec; display: block; }
    .np-gallery figcaption { margin-top: 1mm; font-size: 8.5pt; color: #3d4a5c; }
    .np-agenda { display: grid; grid-template-columns: 18mm 1fr; gap: 2mm 3mm; margin-bottom: 2.4mm; }
    .np-date { color: #10243f; }
    .np-date strong { display: block; font-family: var(--font-news-display), Georgia, serif; font-size: 14pt; line-height: 1; }
    .np-date span { font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: #9c7c45; }
    .np-agenda h3 { margin: 0; font-size: 11pt; font-family: var(--font-news-sans), "Segoe UI", sans-serif; text-transform: uppercase; letter-spacing: 0.04em; }
    .np-agenda p { margin: 0.3mm 0 0; color: #3d4a5c; }
    .np-closing {
      margin: 2mm 0 0; font-family: var(--font-news-display), Georgia, serif; font-style: italic; color: #10243f;
    }
    @page {
      size: A4 portrait;
      margin: 0;
    }
    @media screen {
      .newsletter-print-root.is-preview { background: #e6e0d4; padding: 28px 12px 48px; }
      .newsletter-print-root.is-preview .np-sheet {
        width: 186mm; margin: 0 auto; background: white; padding: 8mm 8mm 10mm;
        box-shadow: 0 16px 40px rgba(16, 36, 63, 0.16);
      }
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 0;
      }
      html, body { margin: 0 !important; padding: 0 !important; }
      .newsletter-print-root { display: block !important; background: white !important; padding: 0 !important; }
      .newsletter-editor, .dashboard-header, .print-header { display: none !important; }
      .np-sheet {
        width: auto !important; margin: 0 !important; box-shadow: none !important; background: white !important;
        padding: 12mm 14mm 16mm !important;
      }
    }
  `

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <article className={`np-sheet${isDecember ? " is-december" : ""}`}>
        <header className="np-mast">
          {isDecember ? <DecemberGarland /> : null}
          <div className="np-mast-top">
            <div className="np-brand">
              <img src="/bemanningslijst-icon.png.png" alt="Bamalite" className="np-logo" />
              <div>
                <div className="np-brand-kicker">Bamalite</div>
                <div className="np-brand-title">Scheepsnieuws</div>
                <div className="np-brand-month">{monthTitleCap}</div>
              </div>
            </div>
            <div className="np-edition">
              <div className="np-edition-label">Editie</div>
              <div className="np-edition-num">{edition}</div>
              <div className="np-edition-year">{year}</div>
            </div>
          </div>
        </header>

        {content.intro.trim() || rubricPhoto("intro") ? (
          rubricPhoto("intro") ? (
            <div className="np-lead-wrap np-with-photo">
              {content.intro.trim() ? <p className="np-lead">{content.intro.trim()}</p> : null}
              <img className="np-rubric-photo" src={rubricPhoto("intro")} alt="Maandboodschap" />
            </div>
          ) : (
            <p className="np-lead">{content.intro.trim()}</p>
          )
        ) : null}

        {kpis.length > 0 || rubricPhoto("figures") ? (
          <PhotoAside photo={rubricPhoto("figures")} alt={figuresMonthLabel(month)} className="np-block">
            <div className="np-rubric">{figuresMonthLabel(month)}</div>
            {kpis.length > 0 ? (
              <div className="np-kpis" style={{ gridTemplateColumns: `repeat(${kpis.length}, minmax(0, 1fr))` }}>
                {kpis.map((item) => (
                  <div key={item.id} className="np-kpi">
                    {item.value.trim() ? <div className="np-kpi-value">{item.value.trim()}</div> : null}
                    {item.title.trim() ? <div className="np-kpi-title">{item.title.trim()}</div> : null}
                    {item.note.trim() ? <div className="np-kpi-note">{item.note.trim()}</div> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </PhotoAside>
        ) : null}

        <SpotlightStory kind="ship" item={content.spotlight} crew={crew} ships={ships} />
        <SpotlightStory kind="crew" item={crewSpotlight} crew={crew} ships={ships} />

        {showPeople ? <div className="np-part">Onze mensen</div> : null}

        {joining.length > 0 || rubricPhoto("joining") ? (
          <PhotoAside photo={rubricPhoto("joining")} alt="Welkom aan boord" className="np-block">
            <div className="np-rubric">Welkom aan boord</div>
            {joining.length > 0 ? (
              <p className="np-blurb">
                {joining.length === 1
                  ? "Wij verwelkomen onze nieuwe collega aan boord. Veel succes en welkom in het team."
                  : "Wij verwelkomen onze nieuwe collega’s aan boord. Veel succes en welkom in het team."}
              </p>
            ) : null}
            <div className={joining.length >= 4 ? "np-cols-2" : ""}>
              {joining.map((person) => (
                <div key={person.id} className="np-person">
                  <div className="np-person-name">{person.fullName}</div>
                  <div className="np-person-meta">
                    {person.company ? `${person.company} • ` : ""}gestart {person.dateLabel}
                  </div>
                </div>
              ))}
            </div>
          </PhotoAside>
        ) : null}

        {birthdays.length > 0 || rubricPhoto("birthdays") ? (
          <PhotoAside photo={rubricPhoto("birthdays")} alt="Verjaardagen" className="np-block">
            <div className="np-rubric">Verjaardagen</div>
            {birthdays.length > 0 ? (
              <p className="np-blurb">
                {birthdays.length === 1
                  ? "Wij feliciteren onze jarige van deze maand."
                  : "Wij feliciteren iedereen die deze maand jarig is."}
              </p>
            ) : null}
            <div className="np-bdays" style={{ columnCount: birthdayColumns }}>
              {birthdays.map((person) => (
                <div key={person.id} className="np-bday">
                  <span className="np-bday-date">{person.dayLabel}</span>
                  <span>{person.fullName}</span>
                </div>
              ))}
            </div>
          </PhotoAside>
        ) : null}

        {anniversaries.length > 0 || rubricPhoto("anniversaries") ? (
          <PhotoAside photo={rubricPhoto("anniversaries")} alt="Dienstjubilea" className="np-block">
            <div className="np-rubric">Dienstjubilea</div>
            {anniversaries.length > 0 ? (
              <p className="np-blurb">
                {anniversaries.length === 1
                  ? "Wij feliciteren onze collega met dit dienstjubileum."
                  : "Wij feliciteren onze collega’s met hun dienstjubileum."}
              </p>
            ) : null}
            <div className={anniversaries.length > 1 ? "np-jubilees" : ""}>
              {anniversaries.map((person) => (
                <article key={person.id} className="np-jubilee">
                  <div className="np-years">
                    <strong>{person.years}</strong>
                    <span>jaar</span>
                  </div>
                  <div>
                    <h3>{person.fullName}</h3>
                    <p>
                      {person.dateLabel}
                      {person.shipName ? ` · ${person.shipName}` : ""}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </PhotoAside>
        ) : null}

        {showFleet ? <div className="np-part">Onze vloot</div> : null}

        {(content.opsUpdate.trim() || (rubricPhoto("ops") && opsItems.length === 0)) ? (
          <PhotoAside photo={opsItems.length === 0 ? rubricPhoto("ops") : ""} alt="Operationele update" className="np-block np-keep">
            <div className="np-rubric">Operationele update</div>
            {content.opsUpdate.trim() ? <p className="np-plain">{content.opsUpdate.trim()}</p> : null}
          </PhotoAside>
        ) : null}

        {opsItems.length > 0 || (rubricPhoto("ops") && opsItems.length > 0) ? (
          <PhotoAside photo={rubricPhoto("ops")} alt="Operationeel deze maand" className="np-block">
            <div className="np-rubric">Operationeel deze maand</div>
            <div className={opsItems.length > 1 ? "np-ops-grid" : ""}>
              {opsItems.map((item) => {
                const meta = OPS_CATEGORIES.find((category) => category.id === item.category)
                const name = shipNameOf(ships, item.shipId)
                return (
                  <article key={item.id} className="np-ops">
                    {name ? <div className="np-ops-ship">{name}</div> : null}
                    <div className="np-ops-meta">
                      {meta?.printLabel || "Operationeel"}
                      {item.period.trim() ? ` • ${item.period.trim()}` : ""}
                    </div>
                    {item.note.trim() ? <p>{item.note.trim()}</p> : null}
                  </article>
                )
              })}
            </div>
          </PhotoAside>
        ) : null}

        {showChart ? (
          <PhotoAside photo={rubricPhoto("chart")} alt="Vloot in cijfers" className="np-block np-chart np-keep">
            <div className="np-rubric">Vloot in cijfers</div>
            {content.chart.title.trim() ? <h2 className="np-display np-h">{content.chart.title.trim()}</h2> : null}
            {chartPoints(content.chart).length > 0 && content.chart.title.trim() ? <FleetChart chart={content.chart} /> : null}
            {content.chart.note.trim() ? <p className="np-chart-note">{content.chart.note.trim()}</p> : null}
          </PhotoAside>
        ) : null}

        {showSafety ? (
          <section className={`np-safety ${content.safety.photoDataUrl ? "" : "no-photo"}`}>
            <div>
              <div className="np-rubric">Veiligheidsmoment</div>
              {content.safety.title.trim() ? <h2 className="np-display np-h">{content.safety.title.trim()}</h2> : null}
              {content.safety.text.trim() ? <p>{content.safety.text.trim()}</p> : null}
            </div>
            {content.safety.photoDataUrl ? (
              <img src={content.safety.photoDataUrl} alt={content.safety.title.trim() || "Veiligheidsmoment"} />
            ) : null}
          </section>
        ) : null}

        {showLesson ? (
          <PhotoAside photo={rubricPhoto("lesson")} alt="Lesson learned van de maand" className="np-block np-lesson np-keep">
            <div className="np-rubric">Lesson learned van de maand</div>
            {lesson.title.trim() ? <h2 className="np-display np-h">{lesson.title.trim()}</h2> : null}
            {lesson.text.trim() ? <p className="np-plain">{lesson.text.trim()}</p> : null}
            {lesson.incidentLabel.trim() ? (
              <p className="np-lesson-ref">Naar aanleiding van het incident: {lesson.incidentLabel.trim()}</p>
            ) : null}
          </PhotoAside>
        ) : null}

        {showFromShips ? <div className="np-part">Vanaf de schepen</div> : null}

        {feature ? (
          <section className="np-block">
            <figure className="np-feature np-keep">
              <img src={feature.imageDataUrl} alt={feature.caption || "Foto van de maand"} />
              <div className="np-rubric np-feature-kicker">Foto van de maand</div>
              <div className="np-meta">
                {[feature.shipName, feature.location].filter(Boolean).join(" • ")}
              </div>
              {feature.caption.trim() ? <p className="np-caption">“{feature.caption.trim()}”</p> : null}
            </figure>
            {gallery.length > 0 ? (
              <>
                <div className={`np-gallery ${gallery.length === 1 ? "one" : ""} ${gallery.length === 2 ? "two" : ""}`}>
                  {gallery.map((photo) => (
                    <figure key={photo.id}>
                      <img src={photo.imageDataUrl} alt={photo.caption || photo.shipName} />
                      <figcaption>
                        <strong>{photo.shipName}</strong>
                        {photo.location ? ` • ${photo.location}` : ""}
                        {photo.caption ? ` — ${photo.caption}` : ""}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {showWorkshop ? (
          <ManualOfficePaper
            rubric="Nieuws vanuit de werkplaats"
            meta="AM Bruinsma BV"
            logoSrc="/am-bruinsma-logo.png.png"
            logoAlt="AM Bruinsma"
            logoClass="round"
            joining={workshopJoining}
            birthdays={workshopBirthdays}
            anniversaries={workshopAnniversaries}
            notes={workshopNotes}
            photo={rubricPhoto("workshop")}
          />
        ) : null}

        {(filledWorkshop(content.bftBirthdays).length ||
          filledWorkshop(content.bftJoining).length ||
          filledWorkshop(content.bftAnniversaries).length ||
          filledNotes(content.bftNotes).length ||
          rubricPhoto("bft")) ? (
          <ManualOfficePaper
            rubric="Bevrachtingskantoor BFT"
            meta="BFT Tanker Logistics"
            logoSrc="/bft-logo.png"
            logoAlt="BFT Tanker Logistics"
            joining={filledWorkshop(content.bftJoining)}
            birthdays={filledWorkshop(content.bftBirthdays)}
            anniversaries={filledWorkshop(content.bftAnniversaries)}
            notes={filledNotes(content.bftNotes)}
            photo={rubricPhoto("bft")}
          />
        ) : null}

        {agenda.length > 0 || rubricPhoto("agenda") ? (
          <PhotoAside photo={rubricPhoto("agenda")} alt="Wat komt eraan?" className="np-block">
            <div className="np-rubric">Wat komt eraan?</div>
            {agenda.map((item) => {
              const when = agendaParts(item.date)
              const ship = shipNameOf(ships, item.shipId)
              return (
                <article key={item.id} className="np-agenda">
                  <div className="np-date">
                    {when ? (
                      <>
                        <strong>{when.day}</strong>
                        <span>{when.month}</span>
                      </>
                    ) : null}
                  </div>
                  <div>
                    {item.title.trim() ? <h3>{item.title.trim()}</h3> : null}
                    {ship ? <div className="np-meta">{ship}</div> : null}
                    {item.note.trim() ? <p>{item.note.trim()}</p> : null}
                  </div>
                </article>
              )
            })}
          </PhotoAside>
        ) : null}

        {showOffice ? (
          <PhotoAside photo={rubricPhoto("office")} alt="Bericht van kantoor" className="np-block np-keep">
            <div className="np-rubric">Bericht van kantoor</div>
            {content.officeUpdates.trim() ? <p className="np-plain">{content.officeUpdates.trim()}</p> : null}
            {content.officeClosing.trim() ? <p className="np-closing">{content.officeClosing.trim()}</p> : null}
          </PhotoAside>
        ) : null}
      </article>
    </>
  )
}
