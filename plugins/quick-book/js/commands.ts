import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { CommandName, toClock, toDuration } from './booking'
import { debug } from './discord'
import type { CommandBody, Preset, Times } from './booking'

interface CommandOption {
	type: number
	name: string
	required?: boolean
}

export interface BookCommand {
	id: string
	application_id: string
	version: string
	name: string
	type?: number
	options?: CommandOption[]
	[key: string]: unknown
}

const Text = 3
const Fields = ['start_date', 'start_hour', 'subspot', 'character', 'duration']
/** These are filled in as text. The spawn's own value comes from the bot. */
const TextFields = ['start_date', 'start_hour', 'character', 'duration']

/** Whether this is a booking command that the form can fill in completely */
export function canFill({ name, type = 1, options = [] }: BookCommand) {
	return (
		name === CommandName &&
		type === 1 &&
		Fields.every(field => options.some(option => option.name === field)) &&
		options.every(
			option =>
				(!option.required || Fields.indexOf(option.name) !== -1) &&
				(TextFields.indexOf(option.name) === -1 || option.type === Text),
		)
	)
}

/** Asks Discord which commands the server's bots have, like the / menu does */
export async function findBookCommand(
	guildId: string,
): Promise<BookCommand | undefined> {
	const [http] = lookupModule(
		withProps<{
			HTTP: {
				get(request: object): Promise<{
					body?: { application_commands?: BookCommand[] }
				}>
			}
		}>('HTTP', 'post'),
	)
	try {
		const { body } = await http!.HTTP.get({
			url: `/guilds/${guildId}/application-command-index`,
			oldFormErrors: true,
		})
		const named = (body?.application_commands ?? []).filter(
			({ name }) => name === CommandName,
		)
		const found = named.filter(canFill)
		debug.commandList = {
			total: body?.application_commands?.length,
			book: named.map(({ options }) =>
				options?.map(({ name, type, required }) => [name, type, required]),
			),
			usable: found.length,
		}
		// Two bots with the same command can't be told apart
		return found.length === 1 ? found[0] : undefined
	} catch (e) {
		debug.commandList = {
			error: (e as { status?: number })?.status ?? String(e),
		}
	}
}

/** A saved hunt made from what was filled in, without booking anything */
export function presetFromForm(
	command: BookCommand,
	guildId: string,
	spawn: { channelId: string; name: string },
	character: string,
	usual: Required<Times>,
	leadDays: number,
): Preset {
	const values: Record<string, string> = {
		// Filled in when booking
		start_date: '',
		start_hour: toClock(usual.start),
		subspot: spawn.name,
		character,
		duration: toDuration(usual.duration),
	}
	const body: CommandBody = {
		type: 2,
		application_id: command.application_id,
		guild_id: guildId,
		channel_id: spawn.channelId,
		data: {
			version: command.version,
			id: command.id,
			name: command.name,
			type: 1,
			options: (command.options ?? [])
				.filter(({ name }) => Fields.indexOf(name) !== -1)
				.map(({ type, name }) => ({ type, name, value: values[name] })),
			application_command: command,
			attachments: [],
		},
	}
	return {
		id: [
			spawn.channelId,
			spawn.name,
			character,
			values.start_hour,
			values.duration,
		].join('|'),
		label: spawn.name,
		guildId,
		channelId: spawn.channelId,
		leadDays,
		findSpawn: spawn.name,
		body,
	}
}
