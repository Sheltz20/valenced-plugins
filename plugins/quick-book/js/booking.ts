export interface Option {
	type: number
	name: string
	value?: unknown
	options?: Option[]
}

/** What Discord sends when you use a slash command */
export interface CommandBody {
	type: number
	application_id: string
	guild_id?: string
	channel_id: string
	session_id?: string
	nonce?: string
	data: { name: string; options?: Option[]; [key: string]: unknown }
	[key: string]: unknown
}

export interface Preset {
	id: string
	label: string
	guildId?: string
	channelId: string
	/** How many days ahead it was booked */
	leadDays: number
	/** Whether to say so when it can be booked and isn't yet */
	remind?: boolean
	/** Dates not to be reminded about, like `2026-12-27` */
	skip?: string[]
	/** Weekdays with their own time. 0 is Sunday. */
	byWeekday?: Record<string, Times>
	/** Set up by hand, so the bot's own value for this spawn is looked up when booking */
	findSpawn?: string
	/** The command as sent, without the parts that belong to one session */
	body: CommandBody
}

/** In minutes */
export interface Times {
	start?: number
	duration?: number
}

/** What can be changed before booking */
export interface Choice extends Times {
	/** Days from today */
	day: number
}

export const CommandName = 'book'
export const MaxPresets = 12
const DayMinutes = 24 * 60

const Weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const Months = [
	'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
	'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)

export const optionOf = (body: CommandBody, name: string) =>
	body.data.options?.find(option => option.name === name)?.value

/** Noon, so changing clocks can't move it to another day */
export function dateOf(day: number, now = new Date()) {
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, 12)
}

const isoDate = (d: Date) =>
	`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The date of a day, like `2026-12-27` */
export const dateKey = (day: number, now?: Date) => isoDate(dateOf(day, now))

/** Stops reminders for one day, and forgets days that have passed. */
export const skipDay = (preset: Preset, day: number, now?: Date): Preset => ({
	...preset,
	skip: [
		...(preset.skip ?? []).filter(date => date >= dateKey(0, now)),
		dateKey(day, now),
	],
})

export function dayLabel(day: number, now = new Date()) {
	const d = dateOf(day, now)
	const word = day === 0 ? 'Today · ' : day === 1 ? 'Tomorrow · ' : ''
	return `${word}${Weekdays[d.getDay()]} ${d.getDate()} ${Months[d.getMonth()]}`
}

/** `9:30` to minutes. Nothing for other formats, which are then sent as they were. */
export function toMinutes(value: unknown) {
	const match = typeof value === 'string' && /^(\d{1,2}):([0-5]\d)$/.exec(value.trim())
	return match ? +match[1]! * 60 + +match[2]! : undefined
}

export const toClock = (minutes: number) =>
	`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

export const toDuration = (minutes: number) =>
	`${Math.floor(minutes / 60)}:${pad(minutes % 60)}`

export function shiftStart(start: number, by: number) {
	return (start + by + DayMinutes) % DayMinutes
}

export const shiftDuration = (duration: number, by: number) =>
	Math.max(15, duration + by)

export const weekdayOf = (day: number, now = new Date()) =>
	dateOf(day, now).getDay()

export const weekdayName = (weekday: number) =>
	[
		'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
	][weekday]!

export const usualTimes = ({ body }: Preset): Times => ({
	start: toMinutes(optionOf(body, 'start_hour')),
	duration: toMinutes(optionOf(body, 'duration')),
})

const sameTimes = (a: Times, b: Times) =>
	a.start === b.start && a.duration === b.duration

/** The time this is normally booked at on that weekday */
export const timesOn = (preset: Preset, weekday: number): Times =>
	preset.byWeekday?.[weekday] ?? usualTimes(preset)

/** The day's normal time, for a number of days from today */
export const choiceFor = (preset: Preset, day: number, now?: Date): Choice => ({
	day,
	...timesOn(preset, weekdayOf(day, now)),
})

export const defaultChoice = (preset: Preset, now?: Date) =>
	choiceFor(preset, preset.leadDays, now)

export const isUsual = (preset: Preset, choice: Choice, now?: Date) =>
	sameTimes(choice, timesOn(preset, weekdayOf(choice.day, now)))

/** Remembers this time for the chosen weekday */
export const setWeekday = (preset: Preset, choice: Choice, now?: Date) =>
	setTimes(preset, weekdayOf(choice.day, now), choice)

export function setTimes(
	preset: Preset,
	weekday: number,
	{ start, duration }: Times,
): Preset {
	const byWeekday = { ...preset.byWeekday }
	if (sameTimes({ start, duration }, usualTimes(preset)))
		delete byWeekday[weekday]
	else byWeekday[weekday] = { start, duration }
	return { ...preset, byWeekday }
}

/** `09:30–11:30, Tue 10:00–12:00` */
export function weekLabel(preset: Preset) {
	return [
		timeLabel(preset, { day: 0, ...usualTimes(preset) }),
		...Object.entries(preset.byWeekday ?? {}).map(
			([weekday, times]) =>
				`${Weekdays[+weekday]} ${timeLabel(preset, { day: 0, ...times })}`,
		),
	].join(', ')
}

export function withTimes(body: CommandBody, { start, duration }: Times): CommandBody {
	const values: Record<string, string | undefined> = {
		start_hour: start === undefined ? undefined : toClock(start),
		duration: duration === undefined ? undefined : toDuration(duration),
	}
	return {
		...body,
		data: {
			...body.data,
			options: body.data.options?.map(option =>
				values[option.name] === undefined
					? option
					: { ...option, value: values[option.name] },
			),
		},
	}
}

export function timeLabel({ body }: Preset, { start, duration }: Choice) {
	if (start === undefined) return String(optionOf(body, 'start_hour') ?? '')
	if (duration === undefined) return toClock(start)
	return `${toClock(start)}–${toClock((start + duration) % DayMinutes)}`
}

/** `Some cave 2-3 [0.0/3h], [SS global: …]` to `Some cave 2-3` */
export const cleanLabel = (text: string) => text.replace(/\s*\[.*$/, '').trim()

/** Makes a saved booking from a command that was just sent, if it is one. */
export function createPreset(
	body: CommandBody,
	/** Names of the choices the bot offered, by value */
	choices: Map<unknown, string>,
	fallbackLabel: string,
	now = new Date(),
): Preset | undefined {
	if (body?.type !== 2 || body.data?.name !== CommandName) return

	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
		String(optionOf(body, 'start_date') ?? '').trim(),
	)
	if (!match || optionOf(body, 'start_hour') === undefined) return

	const booked = new Date(+match[1]!, +match[2]! - 1, +match[3]!, 12)
	const leadDays = Math.max(
		0,
		Math.round((booked.getTime() - dateOf(0, now).getTime()) / 86400000),
	)

	const subspot = optionOf(body, 'subspot')
	const named = cleanLabel(choices.get(subspot) ?? '')
	const own = typeof subspot === 'string' && /[a-z]{3}/i.test(subspot) ? cleanLabel(subspot) : ''

	const saved = JSON.parse(JSON.stringify(body)) as CommandBody
	delete saved.session_id
	delete saved.nonce

	const preset: Preset = {
		id: [
			body.channel_id,
			named || own || subspot,
			...['character', 'start_hour', 'duration'].map(name => optionOf(body, name)),
		].join('|'),
		label: named || own || fallbackLabel,
		guildId: body.guild_id,
		channelId: body.channel_id,
		leadDays,
		body: saved,
	}

	return preset
}

/** Same hunt, whatever the time */
export const huntOf = ({ id }: Preset) =>
	id.split('|').slice(0, 3).join('|').toLowerCase()

/** Hunts with their own time on some days are regular ones, so those get reminders by default. */
export const upgrade = (preset: Preset): Preset =>
	preset.remind === undefined && Object.keys(preset.byWeekday ?? {}).length
		? { ...preset, remind: true }
		: preset

/**
 * Newest first. Booking the same thing again replaces it, keeping its name and weekday times.
 * So does booking it at the time already set for that weekday.
 */
export function addPreset(
	presets: Preset[],
	preset: Preset,
	now?: Date,
) {
	const weekday = weekdayOf(preset.leadDays, now)
	const old =
		presets.find(({ id }) => id === preset.id) ??
		presets.find(
			other =>
				huntOf(other) === huntOf(preset) &&
				sameTimes(timesOn(other, weekday), usualTimes(preset)),
		)
	if (!old) return [preset, ...presets].slice(0, MaxPresets)

	return [
		{
			...preset,
			id: old.id,
			label: old.label,
			byWeekday: old.byWeekday ?? preset.byWeekday,
			remind: old.remind,
			skip: old.skip,
			body: withTimes(preset.body, usualTimes(old)),
		},
		...presets.filter(({ id }) => id !== old.id),
	]
}

export function buildCommand(
	{ body }: Preset,
	{ day, start, duration }: Choice,
	sessionId: string | undefined,
	now = new Date(),
): CommandBody {
	const timed = withTimes(body, { start, duration })
	return {
		...timed,
		session_id: sessionId,
		nonce: createNonce(now.getTime()),
		data: {
			...timed.data,
			options: timed.data.options?.map(option =>
				option.name === 'start_date'
					? { ...option, value: isoDate(dateOf(day, now)) }
					: option,
			),
		},
	}
}

/** A Discord ID for this moment, which is how Discord tells sent commands apart */
const createNonce = (time: number) =>
	(BigInt(time - 1420070400000) * BigInt(4194304)).toString()

const withOption = (body: CommandBody, name: string, value: unknown, extra = {}) => ({
	...body,
	data: {
		...body.data,
		options: body.data.options?.map(option =>
			option.name === name ? { ...option, value, ...extra } : option,
		),
	},
})

/** The same command for another spawn, which may be in another channel */
export const forSpawn = (
	preset: Preset,
	channelId: string,
	subspot: unknown,
): Preset => ({
	...preset,
	channelId,
	body: withOption({ ...preset.body, channel_id: channelId }, 'subspot', subspot),
})

/** Asks the bot which spawns can be picked, like the box does while you type */
export const buildSearch = (
	preset: Preset,
	channelId: string,
	search: string,
	choice: Choice,
	sessionId: string | undefined,
): CommandBody => ({
	...withOption(
		buildCommand(forSpawn(preset, channelId, search), choice, sessionId),
		'subspot',
		search,
		{ focused: true },
	),
	type: 4,
})

export const simple = (name: string) =>
	cleanLabel(name).toLowerCase().replace(/\s+/g, ' ')
const letters = (name: string) => simple(name).replace(/[^a-z0-9]/g, '')

/** Finds a spawn in the bot's list. Nothing if it isn't certain. */
export function matchSpawn(
	choices: { name: string; value: unknown }[],
	spawn: string,
) {
	const exact = choices.filter(({ name }) => simple(name) === simple(spawn))
	const close = exact.length
		? exact
		: choices.filter(({ name }) => letters(name) === letters(spawn))
	return close.length === 1 ? close[0] : undefined
}
