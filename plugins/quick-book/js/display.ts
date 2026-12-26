import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import { convertMessage } from './convert'
import { debug, myId } from './discord'
import type { MessageRecord } from './convert'

interface GenerateArgs {
	message?: MessageRecord
}

interface RowManager {
	prototype?: { generate(args: GenerateArgs): unknown }
}

export interface DisplaySettings {
	/** Shows booking messages as a timetable */
	tidy: boolean
	showFree: boolean
	showPicture: boolean
}

export const DefaultDisplay: DisplaySettings = {
	tidy: true,
	showFree: true,
	showPicture: true,
}

/** Draws booking messages as a timetable. The stored messages stay as they are. */
export function tidyMessages(
	getSettings: () => DisplaySettings,
	onError: (e: unknown) => void,
) {
	const unpatches: (() => void)[] = []
	const status = { tidied: 0, error: '' }
	debug.display = status

	// Turns stored messages into the rows that the native chat list draws
	const unsubscribe = getModules(
		withName<RowManager>('RowManager'),
		({ prototype }) => {
			if (typeof prototype?.generate !== 'function') return
			unpatches.push(
				instead(prototype, 'generate', function (args, original) {
					const { tidy, showFree, showPicture } = getSettings()
					if (tidy)
						try {
							const message = convertMessage(args[0]?.message, {
								now: Math.floor(Date.now() / 1000),
								showFree,
								showPicture,
								myId: myId(),
							})
							if (message) {
								const row = original.call(this, { ...args[0], message })
								status.tidied++
								return row
							}
						} catch (e) {
							// Once is enough, this runs for every message
							if (!status.error) onError(e)
							status.error = getErrorStack(e) ?? String(e)
						}

					// Not a schedule, or something went wrong: draw it as Discord would
					return original.apply(this, args)
				}),
			)
		},
	)

	return () => {
		unsubscribe()
		for (const unpatch of unpatches) unpatch()
	}
}
