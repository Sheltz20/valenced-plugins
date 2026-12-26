import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import { convertMessage } from './convert'
import SettingsComponent from './settings'
import { DefaultSettings, debug, recordMissed } from './shared'
import type { DiscordModules } from '@valenced/discord/types'
import type { MessageRecord } from './convert'
import type { Settings } from './shared'

interface GenerateArgs {
	message?: MessageRecord
}

interface RowManager {
	prototype: { generate(args: GenerateArgs): unknown }
}

type UserStore = DiscordModules.Flux.Store<{
	getCurrentUser(): { id: string } | undefined
}>

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: DefaultSettings },
	start({ cleanup, jsonStorage: storage, plugin }) {
		const fail = (e: unknown) => {
			// Once is enough, this runs for every message
			if (!debug.lastError) plugin.reportError(e)
			debug.lastError = getErrorStack(e) ?? String(e)
		}

		cleanup(
			// Turns stored messages into the rows that the native chat list draws
			getModules(withName<RowManager>('RowManager'), ({ prototype }) => {
				debug.hooked = true
				cleanup(
					instead(prototype, 'generate', function (args, original) {
						const settings: Settings = {
							...DefaultSettings,
							...(storage.cache as Partial<Settings> | undefined),
						}

						debug.drawn++
						if (settings.enabled)
							try {
								const message = convertMessage(args[0]?.message, {
									now: Math.floor(Date.now() / 1000),
									showFree: settings.showFree,
									showPicture: settings.showPicture,
									myId: (Stores.UserStore as UserStore)?.getCurrentUser?.()?.id,
								})

								if (message) {
									const row = original.call(this, { ...args[0], message })
									debug.converted++
									debug.lastConverted = JSON.stringify(args[0]!.message!.embeds)
									return row
								}
								recordMissed(args[0]?.message)
							} catch (e) {
								fail(e)
							}

						// Not a schedule, or something went wrong: draw it as Discord would
						return original.apply(this, args)
					}),
				)
			}),
			() => {
				debug.hooked = false
			},
		)
	},
	SettingsComponent,
})
