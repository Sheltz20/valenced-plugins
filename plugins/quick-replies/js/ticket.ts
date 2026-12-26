export interface User {
	id: string
	bot?: boolean
	username?: string
	globalName?: string | null
}

/** Extra access given to one role (type 0) or person (type 1) in a channel */
export interface Overwrite {
	id: string
	type: number | string
}

export interface TicketMessage {
	author?: User
	content?: string
	embeds?: unknown[]
	components?: unknown[]
	mentions?: (string | { id: string })[]
}

export interface TicketInfo {
	/** Oldest first */
	messages: TicketMessage[]
	topic?: string | null
	channelName?: string
	overwrites: Overwrite[]
	/** Who started it, if the ticket is a thread */
	threadOwnerId?: string
	/** People in the channel's member list, if Discord loaded it */
	listed: string[]
}

export interface Candidates {
	/** Given personal access to the channel. Ticket bots let the customer in this way. */
	access: string[]
	/** Mentioned by a bot or the topic, started the thread, or wrote something */
	active: string[]
	listed: string[]
}

const unique = (ids: (string | undefined)[]) =>
	ids.filter((id, i): id is string => !!id && ids.indexOf(id) === i)

const mentionsIn = (text: string) =>
	(text.match(/<@!?\d+>/g) ?? []).map(mention => mention.replace(/\D/g, ''))

export function getCandidates(info: TicketInfo): Candidates {
	const { messages, topic, overwrites, threadOwnerId, listed } = info
	const mentioned = messages
		.filter(({ author }) => author?.bot)
		.map(({ content, embeds, components, mentions }) => [
			...(mentions ?? []).map(user =>
				typeof user === 'string' ? user : user.id,
			),
			...mentionsIn(JSON.stringify([content, embeds, components])),
		])
		.reduce((all, ids) => all.concat(ids), [])

	return {
		access: unique(
			overwrites
				.filter(({ type }) => type === 1 || type === '1' || type === 'member')
				.map(({ id }) => id),
		),
		active: unique([
			threadOwnerId,
			...mentioned,
			...mentionsIn(topic ?? ''),
			...messages.map(({ author }) =>
				author && !author.bot ? author.id : undefined,
			),
		]),
		listed: unique(listed),
	}
}

export const allCandidates = ({ access, active, listed }: Candidates) =>
	unique([...access, ...active, ...listed])

/** Picks who opened the ticket, or nobody if it isn't clear. */
export function findCreator(
	{ messages, channelName = '' }: TicketInfo,
	{ access, active, listed }: Candidates,
	canTag: (id: string) => boolean,
	getUser: (id: string) => User | undefined,
): string | undefined {
	const people = access.filter(canTag)
	if (people.length) {
		const name = channelName.toLowerCase()
		return (
			people.find(id => {
				const username = getUser(id)?.username?.toLowerCase()
				return !!username && name.includes(username)
			}) ??
			messages.map(({ author }) => author?.id).find(id => !!id && people.includes(id)) ??
			// Profiles that didn't load may be bots
			people.find(id => getUser(id)) ??
			people[0]
		)
	}

	const others = listed.filter(canTag)
	return active.find(canTag) ?? (others.length === 1 ? others[0] : undefined)
}

const simplify = (name: string) =>
	name.toLowerCase().replace(/[\s!-/:-@[-`{-~]/g, '')

export function isExcluded(names: (string | null | undefined)[], excluded: string) {
	const list = excluded.split(',').map(simplify).filter(Boolean)
	return names.some(name => !!name && list.includes(simplify(name)))
}

/** Whether copied text could be a license key, so other copied things don't get sent. */
export const looksLikeKey = (text: string) =>
	/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(text) && /[\d-]/.test(text)
