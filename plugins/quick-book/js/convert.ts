import { formatSchedule } from './timetable'
import { parseSchedule } from './parser'
import type { FormatOptions } from './timetable'
import type { Embed } from './parser'

export interface MessageRecord {
	id: string
	embeds?: Embed[]
	set?(key: string, value: unknown): MessageRecord
}

const NoticeAuthor = /times\s+are\s+in\s+your\s+local\s+time/i

/** Returns a changed copy of the message, or `undefined` if it has no booking schedule. */
export function convertMessage(
	message: MessageRecord | undefined,
	options: FormatOptions & { showPicture: boolean },
): MessageRecord | undefined {
	const embeds = message?.embeds
	if (!message || !Array.isArray(embeds) || !embeds.length) return

	let changed = false
	const result = embeds.map(embed => {
		const schedule = parseSchedule(embed)
		if (!schedule) return embed
		changed = true

		// Written back in the shape it came in
		const raw = 'rawDescription' in embed || 'rawTitle' in embed
		const copy: Embed = {
			...embed,
			[raw ? 'rawTitle' : 'title']: undefined,
			[raw ? 'rawDescription' : 'description']: formatSchedule(
				schedule,
				options,
			),
			fields: [],
		}
		if (!options.showPicture) copy.thumbnail = undefined
		if (NoticeAuthor.test(embed.author?.name ?? '')) copy.author = undefined
		return copy
	})

	if (!changed) return

	// Discord's own copy stays as it was, only the drawn message changes
	if (typeof message.set === 'function') return message.set('embeds', result)
	return Object.assign(Object.create(Object.getPrototypeOf(message)), message, {
		embeds: result,
	})
}
