import { ToastActionCreators } from '@valenced/discord/actions'
import { Stores } from '@valenced/discord/flux'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import {
	allCandidates,
	findCreator,
	getCandidates,
	isExcluded,
	looksLikeKey,
} from './ticket'
import type { Template } from './shared'
import type { Overwrite, TicketInfo, TicketMessage, User } from './ticket'

interface ChatInputs {
	getBestActiveInputForChannelId(
		channelId: string,
	): { insertText(text: string): void } | undefined
}

interface ChannelRecord {
	name?: string
	guild_id?: string | null
	topic?: string | null
	ownerId?: string
	permissionOverwrites?: Record<string, Overwrite> | Overwrite[]
	permissionOverwrites_?: Record<string, Overwrite> | Overwrite[]
}

interface MessageList {
	toArray?(): TicketMessage[]
	_array?: TicketMessage[]
}

// Read when used, as stores aren't ready while the plugin loads
export const stores = () => Stores as unknown as {
	UserStore: {
		getCurrentUser(): User | undefined
		getUser(id: string): User | undefined
	}
	MessageStore: { getMessages(channelId: string): MessageList | undefined }
	ChannelStore: {
		getChannel(id: string): ChannelRecord | undefined
	}
	GuildMemberStore: {
		getMember(guildId: string, id: string): { nick?: string | null } | null
	}
	GuildMemberRequesterStore: {
		requestMember(guildId: string, userId: string): void
	}
	ChannelMemberStore?: {
		getProps(
			guildId: string,
			channelId: string,
		): { rows?: { userId?: string; user?: { id: string } }[] } | undefined
	}
	SelectedChannelStore: {
		getChannelId(): string | undefined
		addChangeListener(callback: () => void): void
		removeChangeListener(callback: () => void): void
	}
}

/** Only kept until Discord restarts. Stops one customer's key going to another. */
let lastKey: { key: string; channelId: string } | undefined

export const currentChannel = () => stores().SelectedChannelStore.getChannelId()

export function currentServer() {
	const channelId = currentChannel()
	return (
		(channelId && stores().ChannelStore.getChannel(channelId)?.guild_id) ||
		undefined
	)
}

export interface Person {
	id: string
	name: string
}

export interface Ticket {
	creator?: Person
	/** Everyone it could be, to pick from */
	people: Person[]
}

/** For the "Copy debug info" button */
export const debug: { ticket?: object } = {}

const LoadTimeout = 3000
const LoadCheck = 150

/** Optional sources, so a change in Discord can't break the rest. */
function attempt<T>(get: () => T): T | undefined {
	try {
		return get()
	} catch {
		return
	}
}

function readTicket(channelId: string): TicketInfo {
	const list = stores().MessageStore.getMessages(channelId)
	const channel = stores().ChannelStore.getChannel(channelId)
	const guildId = channel?.guild_id

	return {
		messages: list?.toArray?.() ?? list?._array ?? [],
		topic: channel?.topic,
		channelName: channel?.name,
		overwrites: Object.values(
			channel?.permissionOverwrites ?? channel?.permissionOverwrites_ ?? {},
		),
		threadOwnerId: channel?.ownerId,
		listed: ((guildId &&
			attempt(() =>
				stores()
					.ChannelMemberStore?.getProps(guildId, channelId)
					?.rows?.map(row => row.user?.id ?? row.userId ?? ''),
			)) ||
			[]) as string[],
	}
}

export async function getTicket(
	channelId: string,
	exclude: string,
): Promise<Ticket> {
	const info = readTicket(channelId)
	const candidates = getCandidates(info)
	const ids = allCandidates(candidates)
	const guildId = stores().ChannelStore.getChannel(channelId)?.guild_id
	const getUser = (id: string) => stores().UserStore.getUser(id)

	// Discord only has people it has shown before, which a new customer isn't
	const missing = () => ids.filter(id => !getUser(id))
	if (guildId && missing().length) {
		for (const id of missing())
			attempt(() =>
				stores().GuildMemberRequesterStore.requestMember(guildId, id),
			)
		for (
			let waited = 0;
			waited < LoadTimeout && missing().length;
			waited += LoadCheck
		)
			await new Promise<void>(resolve => setTimeout(resolve, LoadCheck))
	}

	const nick = (id: string) =>
		guildId
			? attempt(() => stores().GuildMemberStore.getMember(guildId, id)?.nick)
			: undefined
	const myId = stores().UserStore.getCurrentUser()?.id
	const canTag = (id: string) => {
		const user = getUser(id)
		return (
			id !== myId &&
			!user?.bot &&
			!isExcluded([user?.username, user?.globalName, nick(id)], exclude)
		)
	}
	const person = (id: string): Person => {
		const user = getUser(id)
		return {
			id,
			name:
				nick(id) ||
				user?.globalName ||
				user?.username ||
				`Unknown (…${id.slice(-4)})`,
		}
	}

	const id = findCreator(info, candidates, canTag, getUser)
	const ticket: Ticket = {
		creator: id ? person(id) : undefined,
		people: ids.filter(canTag).map(person),
	}
	debug.ticket = {
		channelName: info.channelName,
		channelFields: attempt(() =>
			Object.keys(stores().ChannelStore.getChannel(channelId) ?? {}),
		),
		overwrites: info.overwrites.map(({ id, type }) => ({ id, type })),
		messages: info.messages.length,
		candidates,
		notLoaded: missing(),
		...ticket,
	}
	return ticket
}

function toast(text: string) {
	ToastActionCreators.open('QUICK_REPLIES', { text, variant: 'critical' })
}

export async function applyTemplate(
	{ text }: Template,
	channelId: string,
	creatorId: string | undefined,
) {
	let result = text

	if (result.includes('{user}')) {
		if (!creatorId) toast("Couldn't tell who opened this ticket")
		// Without a name, the space before it goes too
		result = creatorId
			? result.split('{user}').join(`<@${creatorId}>`)
			: result.replace(/ ?\{user\}/g, '').trim()
	}

	if (result.includes('{key}')) {
		const copied = ((await Clipboard.getString()) ?? '').trim()
		let key = '(insert key)'

		if (!looksLikeKey(copied)) toast('No license key copied. Copy it first.')
		else if (lastKey?.key === copied && lastKey.channelId !== channelId)
			toast('That key was used in another ticket. Copy the new one.')
		else {
			key = copied
			lastKey = { key, channelId }
		}
		result = result.split('{key}').join(key)
	}

	const [inputs] = lookupModule(
		withProps<ChatInputs>('getBestActiveInputForChannelId'),
	)
	const input = inputs?.getBestActiveInputForChannelId(channelId)
	if (input) input.insertText(result)
	else {
		Clipboard.setString(result)
		toast("Couldn't reach the chat box. Reply copied, paste it instead.")
	}
}
