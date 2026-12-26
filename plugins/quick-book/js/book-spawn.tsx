import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { useRef, useState } from 'react'
import { dayLabel, optionOf, timeLabel } from './booking'
import { bookSpawn } from './discord'
import { checkSpawns, rangeOf } from './free'
import { forget, openChannel } from './scan'
import { ScrollSheet } from './scroll'
import { ChoiceSteppers } from './stepper'
import type { Choice, Preset } from './booking'
import type { Spawn } from './free'

/** Checks the time for a spawn that was tapped, then books it */
export function BookSpawn({
	guildId,
	spawn,
	preset,
	initial,
	sheetKey,
	back,
}: {
	guildId: string
	spawn: Spawn
	preset: Preset
	initial: Choice
	sheetKey: string
	back(): void
}) {
	const [choice, setChoice] = useState(initial)
	const [busy, setBusy] = useState(false)
	// State is too late to stop a quick second tap
	const running = useRef(false)

	const [{ free, detail }] = checkSpawns([spawn], rangeOf(choice)) as [
		{ free: boolean; detail: string },
	]
	const character = optionOf(preset.body, 'character')

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title={spawn.name}
					subtitle={`#${spawn.channelName}${character ? ` · ${character}` : ''}`}
				/>
			}
		>
			<Design.Text variant="text-md/normal">
				{free ? `🟢 Free, ${detail}` : `🔴 Taken: ${detail}`}
			</Design.Text>
			<Design.Button
				text={`Book ${dayLabel(choice.day)}, ${timeLabel(preset, choice)}`}
				loading={busy}
				disabled={busy || !free}
				onPress={async () => {
					if (running.current) return
					running.current = true
					setBusy(true)
					if (await bookSpawn(preset, spawn, choice)) {
						// What was read before doesn't have this booking
						forget()
						ActionSheetActionCreators.hideActionSheet(sheetKey)
					} else setBusy(false)
					running.current = false
				}}
			/>
			<ChoiceSteppers
				choice={choice}
				preset={preset}
				setDay={day => setChoice({ ...choice, day })}
				change={change => setChoice({ ...choice, ...change })}
			/>
			<Design.Button
				text="Open the channel"
				variant="secondary"
				disabled={busy}
				onPress={() => {
					ActionSheetActionCreators.hideActionSheet(sheetKey)
					openChannel(guildId, spawn.channelId)
				}}
			/>
			<Design.Button
				text="Back"
				variant="secondary"
				disabled={busy}
				onPress={back}
			/>
		</ScrollSheet>
	)
}
