import type { Booking, Schedule } from './parser'

const Weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const Months = [
	'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
	'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]
const DaySeconds = 86400
/** Gaps shorter than this aren't worth showing */
const MinGap = 15 * 60

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
const date = (unix: number) => new Date(unix * 1000)
const sameDate = (a: number, b: number) =>
	date(a).toDateString() === date(b).toDateString()

function time(unix: number) {
	const d = date(unix)
	return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function duration(seconds: number) {
	const minutes = Math.round(seconds / 60)
	const h = Math.floor(minutes / 60)
	const m = minutes % 60
	return [h && `${h}h`, m && `${m}m`].filter(Boolean).join('')
}

export interface FormatOptions {
	/** Unix seconds */
	now: number
	showFree: boolean
	/** To highlight your own bookings */
	myId?: string
}

/** Writes a schedule as Discord markdown. */
export function formatSchedule(
	{ spawn, days, notes }: Schedule,
	{ now, showFree, myId }: FormatOptions,
) {
	const isMine = (b: Booking) => !!myId && b.userId === myId
	const all = days
		.flatMap(day => day.bookings)
		.filter(b => b.end > now)
		.sort((a, b) => a.start - b.start)

	const out: string[] = []
	if (spawn) out.push(`## ${spawn}`)

	// Says when it was checked, because an open chat doesn't redraw as time passes
	const current = all.find(b => b.start <= now)
	const next = all.find(b => b.start > now)
	if (current)
		out.push(`🔴 **Taken** at ${time(now)} · until ${time(current.end)}`)
	else
		out.push(
			`🟢 **Free** at ${time(now)}` +
				(next
					? ` · next ${sameDate(next.start, now) ? '' : `${Weekdays[date(next.start).getDay()]} `}${time(next.start)}`
					: ''),
		)

	for (const day of days) {
		const upcoming = day.bookings.filter(b => b.end > now)
		if (day.end <= now && !upcoming.length) continue

		const d = date(day.start)
		const word =
			day.start <= now && now < day.end
				? 'Today · '
				: day.start <= now + DaySeconds && now + DaySeconds < day.end
					? 'Tomorrow · '
					: ''
		out.push(
			'',
			`### ${word}${Weekdays[d.getDay()]} ${d.getDate()} ${Months[d.getMonth()]}`,
		)

		if (!upcoming.length) 
			out.push(day.bookings.length ? 'No more bookings' : 'No bookings')

		for (const booking of upcoming) {
			// Booked days run past midnight
			const nextDay = sameDate(booking.start, day.start)
				? ''
				: ` (${Weekdays[date(booking.start).getDay()]})`
			// No dot here, as the bot puts its own online/offline dot after the name
			const mark = isMine(booking) ? '⭐ ' : ''
			out.push(
				`\`${time(booking.start)}–${time(booking.end)}\`  ${mark}**${booking.player}**${nextDay}`,
			)

			if (!showFree) continue
			const following = all[all.indexOf(booking) + 1]
			if (!following) out.push(`\`${time(booking.end)} on   \`  🟢 free`)
			else if (following.start - booking.end >= MinGap)
				out.push(
					`\`${time(booking.end)}–${time(following.start)}\`  🟢 free ${duration(following.start - booking.end)}`,
				)
		}
	}

	if (notes.length) out.push('', ...notes)
	return out.join('\n')
}
