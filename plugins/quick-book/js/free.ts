import { choiceFor, dateKey, dateOf, dayLabel, optionOf, simple, toClock } from './booking'
import { parseSchedule } from './parser'
import type { Choice, Preset } from './booking'
import type { Booking, Embed } from './parser'

export interface Spawn {
	name: string
	channelId: string
	channelName: string
	/** In order, with the ones that have ended left out by the bot */
	bookings: Booking[]
}

export interface RawMessage {
	embeds?: Embed[]
}

/** Who counts as you */
export interface Me {
	id?: string
	characters: string[]
}

export interface MyBooking extends Booking {
	spawn: Spawn
}

export interface Result {
	spawn: Spawn
	free: boolean
	detail: string
}

/** Reads the schedules out of a channel's messages, newest message first. */
export function readSpawns(
	messages: RawMessage[],
	channelId: string,
	channelName: string,
): Spawn[] {
	const spawns: Spawn[] = []
	for (const { embeds } of messages)
		for (const embed of embeds ?? []) {
			const schedule = parseSchedule(embed)
			if (!schedule) continue

			const name = schedule.spawn || channelName
			// An older message for the same spawn is out of date
			if (spawns.some(spawn => spawn.name === name)) continue

			spawns.push({
				name,
				channelId,
				channelName,
				bookings: schedule.days
					.reduce<Booking[]>((all, day) => all.concat(day.bookings), [])
					.sort((a, b) => a.start - b.start),
			})
		}

	// Discord gives the newest first, the channel shows them the other way around
	return spawns.reverse()
}

/** Start and end of a choice, in Unix seconds */
export function rangeOf(
	{ day, start = 0, duration = 120 }: Choice,
	now = new Date(),
) {
	const d = dateOf(day, now)
	const from =
		new Date(
			d.getFullYear(), d.getMonth(), d.getDate(),
			Math.floor(start / 60), start % 60,
		).getTime() / 1000
	return { from, to: from + duration * 60 }
}

export const clock = (unix: number) => {
	const d = new Date(unix * 1000)
	return toClock(d.getHours() * 60 + d.getMinutes())
}

export const length = (seconds: number) => {
	const minutes = Math.floor(seconds / 60)
	const h = Math.floor(minutes / 60)
	return `${h ? `${h}h` : ''}${minutes % 60 || !h ? `${minutes % 60}m` : ''}`
}

/** What's free at this moment, the ones free for longest first */
export function checkNow(spawns: Spawn[], now = Date.now() / 1000): Result[] {
	const freeFor = ({ bookings }: Spawn) =>
		(bookings.find(b => b.start > now)?.start ?? Infinity) - now

	return checkSpawns(spawns, { from: now, to: now + 1 })
		.map(result => {
			const left = freeFor(result.spawn)
			if (!result.free) {
				const current = result.spawn.bookings.find(
					b => b.start <= now && b.end > now,
				)
				return current
					? { ...result, detail: `${plain(current.player)} until ${clock(current.end)}` }
					: result
			}
			return {
				...result,
				detail:
					left < 86400
						? `free for ${length(left)}, until ${clock(now + left)}`
						: 'nothing booked after',
			}
		})
		.sort((a, b) => {
			const x = freeFor(a.spawn)
			const y = freeFor(b.spawn)
			return x === y ? 0 : y > x ? 1 : -1
		})
}

/** `[Name](link)` to `Name` */
export const plain = (player: string) => player.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim()

export function checkSpawns(
	spawns: Spawn[],
	{ from, to }: { from: number; to: number },
): Result[] {
	return spawns.map(spawn => {
		const clashes = spawn.bookings.filter(b => b.start < to && b.end > from)
		if (clashes.length)
			return {
				spawn,
				free: false,
				detail: clashes
					.map(b => `${clock(b.start)}–${clock(b.end)} ${plain(b.player)}`)
					.join(', '),
			}

		const next = spawn.bookings.find(b => b.start >= to)
		return {
			spawn,
			free: true,
			detail:
				next && next.start - from < 86400
					? `free until ${clock(next.start)}`
					: 'nothing booked after',
		}
	})
}

const Quarter = 15

/**
 * A booking that starts at the next quarter of an hour and fits before the next one.
 * Two hours if there's room.
 */
export function nowChoice({ bookings }: Spawn, now = new Date()): Choice {
	const minutes = now.getHours() * 60 + now.getMinutes()
	const rounded = Math.ceil(minutes / Quarter) * Quarter
	const choice = {
		day: rounded >= 1440 ? 1 : 0,
		start: rounded % 1440,
		duration: 120,
	}
	const { from } = rangeOf(choice, now)
	const next = bookings.find(b => b.end > from)
	const room = next
		? Math.floor((next.start - from) / 60 / Quarter) * Quarter
		: choice.duration
	return { ...choice, duration: Math.max(Quarter, Math.min(120, room)) }
}

export const isMine = ({ userId, player }: Booking, { id, characters }: Me) =>
	(!!id && userId === id) ||
	characters.some(character => simple(plain(player)) === simple(character))

export const charactersOf = (presets: Preset[]) =>
	presets
		.map(({ body }) => String(optionOf(body, 'character') ?? '').trim())
		.filter((name, i, all) => name && all.indexOf(name) === i)

/** Your bookings that haven't ended, soonest first */
export function myBookings(
	spawns: Spawn[],
	me: Me,
	now = Date.now() / 1000,
): MyBooking[] {
	return spawns
		.reduce<MyBooking[]>(
			(all, spawn) =>
				all.concat(
					spawn.bookings
						.filter(booking => booking.end > now && isMine(booking, me))
						.map(booking => ({ ...booking, spawn })),
				),
			[],
		)
		.sort((a, b) => a.start - b.start)
}

/** `Today · Sat 26 Dec` */
export function dayOf(unix: number, now = new Date()) {
	const d = new Date(unix * 1000)
	const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
	return dayLabel(
		Math.round((noon.getTime() - dateOf(0, now).getTime()) / 86400000),
		now,
	)
}

/** Upcoming days that can be booked by now, given how far ahead that's allowed */
export function openDays(preset: Preset, aheadHours: number, now = new Date()) {
	const time = now.getTime() / 1000
	const open: Choice[] = []
	for (let day = 0; day <= Math.ceil(aheadHours / 24) + 1; day++) {
		const choice = choiceFor(preset, day, now)
		if (choice.start === undefined) continue
		const { from } = rangeOf(choice, now)
		if (from > time && from - time <= aheadHours * 3600) open.push(choice)
	}
	return open
}

/**
 * Days that can be booked, where nobody has the slot and you have nothing else in that channel.
 * Nothing if the schedule wasn't found, as then it can't be known.
 */
export function missingDays(
	preset: Preset,
	spawns: Spawn[],
	aheadHours: number,
	myId?: string,
	now = new Date(),
): Choice[] | undefined {
	const named = (name: unknown) =>
		spawns.find(spawn => simple(spawn.name) === simple(String(name)))
	const spawn = named(preset.label) ?? named(optionOf(preset.body, 'subspot'))
	if (!spawn) return

	const mine = spawns
		.reduce<Booking[]>((all, { bookings }) => all.concat(bookings), [])
		.filter(booking =>
			isMine(booking, { id: myId, characters: charactersOf([preset]) }),
		)

	return openDays(preset, aheadHours, now).filter(choice => {
		const date = dateOf(choice.day, now).toDateString()
		return (
			(preset.skip ?? []).indexOf(dateKey(choice.day, now)) === -1 &&
			// Booked at another time counts too
			!mine.some(b => new Date(b.start * 1000).toDateString() === date) &&
			checkSpawns([spawn], rangeOf(choice, now))[0]!.free
		)
	})
}
