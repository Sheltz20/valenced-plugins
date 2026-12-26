/** Discord's embed, as stored on a message record. Older/raw shapes have no `raw` prefix. */
export interface Embed {
	rawTitle?: string
	title?: string
	rawDescription?: string
	description?: string
	fields?: {
		rawName?: string
		name?: string
		rawValue?: string
		value?: string
	}[]
	author?: { name?: string }
	thumbnail?: unknown
	[key: string]: unknown
}

export interface Booking {
	/** Unix seconds */
	start: number
	end: number
	/** Markdown, usually a link to the character's page */
	player: string
	userId?: string
}

export interface Day {
	/** Unix seconds */
	start: number
	end: number
	bookings: Booking[]
}

export interface Schedule {
	spawn: string
	days: Day[]
	/** Lines that weren't understood. Shown at the bottom, so nothing gets lost. */
	notes: string[]
}

const Stamp = '<t:(-?\\d+)(?::([a-zA-Z]))?>'
/** Two timestamps with an arrow or dash between them */
const Pair = new RegExp(`${Stamp}([^\\w<]{1,12})${Stamp}(.*)$`)
const Relative = /^<t:-?\d+:R>$/
const Mention = /<@!?(\d+)>/
const LocalTimeNotice = /times\s+are\s+in\s+your\s+local\s+time/i
const Invisible = /[\u200b-\u200f\u2060\ufeff\u3164\u2800]/g

const str = (...values: unknown[]) =>
	(values.find(v => typeof v === 'string') as string | undefined) ?? ''

export function embedText(embed: Embed) {
	const parts = [
		str(embed.rawTitle, embed.title),
		str(embed.rawDescription, embed.description),
	]
	for (const field of embed.fields ?? [])
		parts.push(
			str(field.rawName, field.name),
			str(field.rawValue, field.value),
		)
	return parts.join('\n')
}

/** Returns `null` for anything that isn't a booking schedule. */
export function parseSchedule(embed: Embed): Schedule | null {
	const lines = embedText(embed)
		.split(/\r?\n/)
		.map(line => line.replace(Invisible, '').trim())
		.filter(Boolean)

	const days: Day[] = []
	const before: string[] = []
	const notes: string[] = []
	// The bot's own notice, also there when nothing is booked
	let isSchedule = LocalTimeNotice.test(embed.author?.name ?? '')
	let last: Booking | undefined

	for (const line of lines) {
		const pair = Pair.exec(line)
		if (pair && (/^d$/i.test(pair[2] ?? '') || !/[-–—](?!>)/.test(pair[3]!))) {
			days.push({ start: +pair[1]!, end: +pair[4]!, bookings: [] })
			last = undefined
			continue
		}

		if (pair) {
			// A schedule always starts with a day
			if (!days.length) return null
			last = { start: +pair[1]!, end: +pair[4]!, player: '' }
			readDetails(last, pair[6]!)
			days[days.length - 1]!.bookings.push(last)
			continue
		}

		if (LocalTimeNotice.test(line)) {
			isSchedule = true
			continue
		}

		// Details may be on the line after the times
		if (last && !last.player && line.includes('|')) {
			readDetails(last, line)
			continue
		}

		;(days.length ? notes : before).push(line)
	}

	if (!days.length && !(isSchedule && before.length)) return null

	for (const { bookings } of days) {
		bookings.sort((a, b) => a.start - b.start)
		for (const b of bookings)
			b.player ||= b.userId ? `<@${b.userId}>` : 'Unknown player'
	}
	days.sort((a, b) => a.start - b.start)

	// Prefer a heading, as the title may be something else
	const headingAt = before.findIndex(line => /^#{1,3}\s/.test(line))
	const [spawn] = before.splice(Math.max(headingAt, 0), 1)

	return {
		spawn: (spawn ?? '').replace(/^#{1,3}\s+/, '').replace(/^\*\*(.+)\*\*$/, '$1'),
		days,
		notes: [...before, ...notes],
	}
}

function readDetails(booking: Booking, text: string) {
	for (const raw of text.split('|')) {
		const part = raw.trim().replace(/\s+\]\(/, '](')
		// When it was booked isn't shown
		if (!part || Relative.test(part)) continue

		const mention = Mention.exec(part)
		if (mention) booking.userId ??= mention[1]
		else booking.player += (booking.player && ' ') + part
	}
}
