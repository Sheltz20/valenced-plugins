import { ToastActionCreators } from '@valenced/discord/actions'
import {
	onAnyFluxEventDispatched,
	onFluxEventDispatched,
	Stores,
} from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { before } from '@valenced/patcher'
import {
	addPreset,
	buildCommand,
	buildSearch,
	CommandName,
	createPreset,
	forSpawn,
	matchSpawn,
} from './booking'
import type { Choice, CommandBody, Preset } from './booking'

interface Request {
	url?: unknown
	body?: unknown
}

interface HTTP {
	post(request: Request, callback?: unknown): Promise<{ ok?: boolean; status?: number }>
}

export const stores = () =>
	Stores as unknown as {
		AuthenticationStore: {
			getSessionId?(): string | undefined
			getId?(): string | undefined
		}
		ChannelStore: {
			getChannel(
				id: string,
			): { name?: string; guild_id?: string | null } | undefined
		}
		SelectedChannelStore: {
			getChannelId(): string | undefined
			addChangeListener(callback: () => void): void
			removeChangeListener(callback: () => void): void
		}
	}

/** For the "Copy debug info" button. Has no login details in it. */
export const debug: Record<string, unknown> = { hooked: false }

export const debugText = () =>
	JSON.stringify({ version: '0.9.0', ...debug }, null, 2)

/** Told where a booking was made, to know where to look for yours */
let onBooked: ((guildId: string, channelId: string) => void) | undefined

export function watchBooked(callback: typeof onBooked) {
	onBooked = callback
	return () => {
		onBooked = undefined
	}
}

function remember(channelId: string) {
	const guildId = stores().ChannelStore.getChannel(channelId)?.guild_id
	if (guildId) onBooked?.(guildId, channelId)
}

const MaxChoices = 500
const choices = new Map<unknown, string>()
let http: HTTP | undefined
let sending = false

export const toast = (text: string, bad = false) =>
	ToastActionCreators.open('QUICK_BOOK', {
		text,
		variant: bad ? 'critical' : 'success',
	})

export const myId = () => stores().AuthenticationStore.getId?.()

export function currentGuild() {
	const channelId = stores().SelectedChannelStore.getChannelId()
	return (
		(channelId && stores().ChannelStore.getChannel(channelId)?.guild_id) ||
		undefined
	)
}

const isInteractions = (url: unknown) =>
	typeof url === 'string' && /\/interactions\/?(\?|$)/.test(url)

/**
 * Finds the command in a request. It may be the body itself, or JSON text inside a form,
 * depending on how this version of Discord sends it.
 */
function findCommand(value: any, depth = 0): CommandBody | undefined {
	if (!value || depth > 6) return
	if (typeof value === 'string') {
		if (value[0] !== '{' || value.indexOf('"data"') === -1) return
		try {
			return findCommand(JSON.parse(value), depth + 1)
		} catch {
			return
		}
	}
	if (typeof value !== 'object') return
	if (value.type && typeof value.data?.name === 'string' && value.application_id)
		return value

	const inner: unknown[] = Array.isArray(value)
		? value
		: Object.keys(value).map(key => value[key])
	for (const item of inner) {
		const found = findCommand(item, depth + 1)
		if (found) return found
	}
}

/** Names and types only, to see how a request is built */
function shapeOf(value: any, depth = 0): unknown {
	if (value === null || typeof value !== 'object') return typeof value
	if (depth > 3) return '…'
	if (Array.isArray(value)) return value.slice(0, 4).map(v => shapeOf(v, depth + 1))
	const shape: Record<string, unknown> = {}
	for (const key of Object.keys(value).slice(0, 30))
		shape[key] = shapeOf(value[key], depth + 1)
	return shape
}

function describe(body: CommandBody) {
	const { application_command, ...data } = body.data
	return { ...body, session_id: undefined, nonce: undefined, data }
}

export function watchCommands(
	getPresets: () => Preset[],
	save: (presets: Preset[]) => void,
	onError: (e: unknown) => void,
) {
	const patched = new Set<HTTP>()
	const unpatches: (() => void)[] = []

	const onRequest = (HTTP: HTTP, request: Request | undefined) => {
		if (sending || !isInteractions(request?.url)) return

		const body = findCommand(request)
		debug.interactions = ((debug.interactions as number) ?? 0) + 1
		// Suggestions while typing are sent the same way
		if (body && body.type !== 2) return

		// The one Discord uses itself
		http = HTTP
		debug.lastRequest = shapeOf(request)
		debug.lastName = body?.data.name ?? 'not found'
		if (!body || body.data.name !== CommandName) return

		debug.lastCommand = describe(body)
		remember(body.channel_id)
		const channel = stores().ChannelStore.getChannel(body.channel_id)
		const preset = createPreset(body, choices, channel?.name ?? 'Booking')
		debug.lastSaved = preset?.label ?? 'not understood'
		if (!preset) {
			toast("Quick Book couldn't read that booking", true)
			return
		}

		// Not every version includes the server
		preset.guildId ??= channel?.guild_id ?? undefined
		const before = getPresets()
		const after = addPreset(before, preset)
		save(after)
		if (!before.some(({ id }) => id === after[0]!.id))
			toast(`Saved to Quick Book: ${preset.label}`)
	}

	const unsubscribe = getModules(
		withProps<{ HTTP: HTTP }>('HTTP', 'post'),
		({ HTTP }) => {
			if (typeof HTTP?.post !== 'function' || patched.has(HTTP)) return
			patched.add(HTTP)
			http ??= HTTP
			debug.hooked = true
			unpatches.push(
				before(HTTP, 'post', args => {
					try {
						onRequest(HTTP, args[0])
					} catch (e) {
						debug.lastError = String((e as Error)?.stack ?? e)
						onError(e)
					}
					// The command itself always goes through as it was
					return args
				}),
			)
		},
	)

	return () => {
		unsubscribe()
		for (const unpatch of unpatches) unpatch()
		http = undefined
		debug.hooked = false
	}
}

/** Which command events Discord fired, in case it doesn't send commands through `post`. */
export function watchEvents() {
	const events: Record<string, unknown> = {}
	debug.events = events
	return onAnyFluxEventDispatched(payload => {
		if (/INTERACTION|APPLICATION_COMMAND/.test(String(payload?.type)))
			events[payload.type] = Object.keys(payload)
		return payload
	})
}

type BotChoice = { name: string; value: unknown }

/** Searches waiting for the bot's answer */
let waiting: { nonce?: string; done(choices: BotChoice[]): void }[] = []
const AnswerTimeout = 6000

/** The bot's suggestions, as a command may only hold an ID for the chosen one. */
export function watchChoices() {
	return onFluxEventDispatched<{
		nonce?: string
		choices?: { name?: string; value?: unknown }[]
	}>(
		'APPLICATION_COMMAND_AUTOCOMPLETE_RESPONSE',
		payload => {
			if (Array.isArray(payload.choices))
				for (const choice of payload.choices)
					if (choice?.name) {
						if (choices.size >= MaxChoices) choices.clear()
						choices.set(choice.value, choice.name)
					}
			for (const search of waiting.slice())
				if (!payload.nonce || payload.nonce === search.nonce)
					search.done((payload.choices ?? []) as BotChoice[])
			return payload
		},
	)
}

/** Sends one booking. Never retries, so it can't book twice. */
export async function book(preset: Preset, choice: Choice) {
	if (sending) return false
	if (!http) {
		toast("Couldn't reach Discord. Use /book for this one.", true)
		return false
	}

	const channel = stores().ChannelStore.getChannel(preset.channelId)?.name
	const body = buildCommand(
		preset,
		choice,
		stores().AuthenticationStore.getSessionId?.(),
	)
	debug.lastSent = describe(body)

	try {
		sending = true
		const request = http.post({ url: '/interactions', body })
		sending = false
		const response = await request
		debug.lastResult = response?.status
		if (response?.ok === false) throw response
		remember(preset.channelId)
		toast(`Sent. Check the bot's reply${channel ? ` in #${channel}` : ''}.`)
		return true
	} catch (e) {
		const error = e as { status?: number; body?: unknown; message?: string }
		debug.lastResult = {
			status: error?.status,
			body: error?.body,
			message: error?.message,
		}
		toast(
			`Discord refused it${error?.status ? ` (${error.status})` : ''}. Use /book once to save it again.`,
			true,
		)
		return false
	} finally {
		sending = false
	}
}

async function searchSpawns(
	preset: Preset,
	channelId: string,
	search: string,
	choice: Choice,
): Promise<BotChoice[]> {
	const body = buildSearch(
		preset,
		channelId,
		search,
		choice,
		stores().AuthenticationStore.getSessionId?.(),
	)
	// Listening first, as the answer can arrive before the request is done
	const answer = new Promise<BotChoice[]>(resolve => {
		const entry = {
			nonce: body.nonce,
			done(choices: BotChoice[]) {
				clearTimeout(timer)
				waiting = waiting.filter(other => other !== entry)
				resolve(choices)
			},
		}
		const timer = setTimeout(() => entry.done([]), AnswerTimeout)
		waiting.push(entry)
	})
	await http!.post({ url: '/interactions', body })
	return answer
}

/** Books any spawn, using a saved booking for the character and the rest. */
export async function bookSpawn(
	preset: Preset,
	spawn: { channelId: string; name: string },
	choice: Choice,
) {
	if (!http) {
		toast("Couldn't reach Discord. Use /book for this one.", true)
		return false
	}

	try {
		let choices = await searchSpawns(preset, spawn.channelId, '', choice)
		let found = matchSpawn(choices, spawn.name)
		if (!found) {
			// Bots only show 25 at a time
			choices = await searchSpawns(preset, spawn.channelId, spawn.name, choice)
			found = matchSpawn(choices, spawn.name)
		}
		debug.lastSearch = {
			spawn: spawn.name,
			offered: choices.map(({ name, value }) => [name, value]),
			picked: found?.name,
		}
		if (!found) {
			toast(
				choices.length
					? `The bot didn't list ${spawn.name}. Use /book there.`
					: "The bot didn't answer. Use /book there.",
				true,
			)
			return false
		}
		return await book(forSpawn(preset, spawn.channelId, found.value), choice)
	} catch (e) {
		const error = e as { status?: number; message?: string }
		debug.lastSearch = { error: error?.status ?? error?.message }
		toast("Couldn't get the spawn list. Nothing was booked.", true)
		return false
	}
}

/** Books a saved hunt */
export const bookPreset = (preset: Preset, choice: Choice) =>
	preset.findSpawn
		? bookSpawn(
				preset,
				{ channelId: preset.channelId, name: preset.findSpawn },
				choice,
			)
		: book(preset, choice)
