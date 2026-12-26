import { Stores } from '@valenced/discord/flux'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { debug } from './discord'
import { readSpawns } from './free'
import type { RawMessage, Spawn } from './free'

export interface Channel {
	id: string
	name: string
	type: number
	parent_id?: string | null
}

export interface Area {
	id: string
	name: string
	channels: Channel[]
}

export interface Scan {
	spawns: Spawn[]
	/** Channels that couldn't be read */
	failed: number
}

const channelStores = () =>
	Stores as unknown as {
		GuildChannelStore: {
			getChannels(
				guildId: string,
			): { SELECTABLE?: { channel: Channel }[] } | undefined
		}
		ChannelStore: { getChannel(id: string): Channel | undefined }
		SelectedChannelStore: { getChannelId(): string | undefined }
	}

const TextTypes = [0, 5]
const MessageLimit = 50
/** Between channels, so it's no faster than someone flicking through them */
const Pause = 1000
const KeepFor = 5 * 60 * 1000
export const MaxChannels = 40

const seen = new Map<string, { at: number; spawns: Spawn[] }>()
const sleep = (ms: number) =>
	new Promise<void>(resolve => setTimeout(resolve, ms))

/** A category that's only for booking. Its name may have emojis or symbols around it. */
export const isClaims = ({ name }: Area) =>
	name.toLowerCase().replace(/[^a-z]/g, '').indexOf('respawnclaim') !== -1

/** The booking categories if there are any, otherwise all of them to pick from */
export function getAreas(guildId: string): Area[] {
	const all = allAreas(guildId)
	const claims = all.filter(isClaims)
	return claims.length ? claims : all
}

/** The categories with text channels you can open */
function allAreas(guildId: string): Area[] {
	const areas: Area[] = []
	const entries =
		channelStores().GuildChannelStore.getChannels(guildId)?.SELECTABLE ?? []
	for (const { channel } of entries) {
		if (!channel || TextTypes.indexOf(channel.type) === -1) continue
		const id = channel.parent_id ?? 'none'
		let area = areas.find(area => area.id === id)
		if (!area) {
			area = {
				id,
				name: channelStores().ChannelStore.getChannel(id)?.name ?? 'No category',
				channels: [],
			}
			areas.push(area)
		}
		area.channels.push(channel)
	}
	return areas
}

/** The category of the open channel */
export function currentArea() {
	const id = channelStores().SelectedChannelStore.getChannelId()
	return (id && channelStores().ChannelStore.getChannel(id)?.parent_id) || 'none'
}

/** Reads channels again next time. All of them if none are given. */
export function forget(ids?: string[]) {
	if (ids) for (const id of ids) seen.delete(id)
	else seen.clear()
}

async function readChannel(id: string, name: string) {
	const [http] = lookupModule(
		withProps<{
			HTTP: {
				get(request: object): Promise<{ body?: RawMessage[] }>
			}
		}>('HTTP', 'post'),
	)
	const { body } = await http!.HTTP.get({
		url: `/channels/${id}/messages`,
		query: { limit: MessageLimit },
		oldFormErrors: true,
	})
	const spawns = readSpawns(Array.isArray(body) ? body : [], id, name)
	seen.set(id, { at: Date.now(), spawns })
	return spawns
}

/** One channel, always read again */
export const readNow = (channelId: string) =>
	readChannel(
		channelId,
		channelStores().ChannelStore.getChannel(channelId)?.name ?? '',
	)

/** Reads the channels one at a time. Only runs when asked, and stops with `isStopped`. */
export async function scan(
	channels: Channel[],
	onProgress: (done: number, scan: Scan) => void,
	isStopped: () => boolean,
): Promise<Scan> {
	const result: Scan = { spawns: [], failed: 0 }
	const list = channels.slice(0, MaxChannels)

	for (let i = 0; i < list.length; i++) {
		const { id, name } = list[i]!
		const known = seen.get(id)
		if (known && Date.now() - known.at < KeepFor)
			result.spawns = result.spawns.concat(known.spawns)
		else {
			try {
				const spawns = await readChannel(id, name)
				result.spawns = result.spawns.concat(spawns)
			} catch (e) {
				result.failed++
				const { status, message } = (e ?? {}) as {
					status?: number
					message?: string
				}
				debug.scanError = { channel: name, status, message }
				// Told to slow down, so stop rather than push on
				if (status === 429) {
					result.failed += list.length - i - 1
					break
				}
			}
			if (isStopped()) break
			if (i < list.length - 1) await sleep(Pause)
		}
		if (isStopped()) break
		onProgress(i + 1, { ...result })
	}

	debug.scan = {
		channels: list.length,
		spawns: result.spawns.map(({ name, bookings }) => `${name}: ${bookings.length}`),
		failed: result.failed,
	}
	return result
}

export function openChannel(guildId: string, channelId: string) {
	lookupModule(
		withProps<{ transitionToGuild(guildId: string, channelId?: string): void }>(
			'transitionToGuild',
		),
	)[0]?.transitionToGuild(guildId, channelId)
}
