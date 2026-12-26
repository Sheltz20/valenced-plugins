export interface Settings {
	enabled: boolean
	showFree: boolean
	showPicture: boolean
}

export const DefaultSettings: Settings = {
	enabled: true,
	showFree: true,
	showPicture: true,
}

/** What the plugin has seen this session, for the "Copy debug info" button. */
export const debug = {
	hooked: false,
	converted: 0,
	lastError: '',
	/** Messages Discord drew since the plugin started */
	drawn: 0,
	/** Raw data of the last message that looked like a schedule but wasn't recognised */
	lastMissed: '',
	lastConverted: '',
}

const LooksLikeSchedule = /in\s+your\s+local\s+time/i
const HasTimestamp = /<t:\d+|"timestamp"/
const MaxLength = 12000

/** Remembers a message that wasn't converted, whichever way the bot built it. */
export function recordMissed(message: object | undefined) {
	const { content, embeds, components, messageSnapshots } = (message ??
		{}) as Record<string, unknown>
	const has = (v: unknown) => Array.isArray(v) && v.length > 0
	if (!has(embeds) && !has(components) && !has(messageSnapshots)) return

	const json = JSON.stringify({ content, embeds, components, messageSnapshots })
	const likely = LooksLikeSchedule.test(json)
	// Another message with a timestamp in it mustn't replace the schedule
	if (likely || (HasTimestamp.test(json) && !LooksLikeSchedule.test(debug.lastMissed)))
		debug.lastMissed = json.slice(0, MaxLength)
}
