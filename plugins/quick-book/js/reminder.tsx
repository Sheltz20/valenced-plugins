import { AlertActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { AppState } from 'react-native'
import { dayLabel, skipDay, timeLabel } from './booking'
import { debug, myId } from './discord'
import { missingDays, openDays } from './free'
import { readNow } from './scan'
import type { Choice, Preset } from './booking'

const Key = 'dev.tibiavision.quick-book.reminder'
const Minute = 60 * 1000
/** After opening Discord, so it can load first */
const FirstCheck = 10 * 1000
const Tick = 5 * Minute
/** Between reads of the channel */
const CheckEvery = 30 * Minute
const Snooze = 120 * Minute

let nextCheck = 0
let checking = false

/** Looks again soon, for when there's another day to book */
export function recheckSoon() {
	nextCheck = 0
}

/** Pops up when a daily hunt can be booked and isn't. Only while Discord is open. */
export function startReminders(
	getPresets: () => Preset[],
	getAhead: () => number,
	open: (preset: Preset, day: number) => void,
	save: (preset: Preset) => void,
) {
	let stopped = false

	/** One day at a time, the soonest first */
	const show = (preset: Preset, [choice, ...others]: Choice[]) => {
		nextCheck = Date.now() + Snooze
		const dismiss = () => AlertActionCreators.dismissAlert(Key)
		const { day } = choice!
		AlertActionCreators.openAlert(
			Key,
			<Design.AlertModal
				title={`Book ${preset.label}?`}
				content={`${dayLabel(day)}, ${timeLabel(preset, choice!)} is still free, and you have nothing booked here that day.${
					others.length ? `\n\n${others.length} more to book after this.` : ''
				}`}
				actions={
					<>
						<Design.AlertActionButton
							text="Book"
							variant="primary"
							onPress={() => {
								dismiss()
								open(preset, day)
							}}
						/>
						<Design.AlertActionButton
							text="Ignore this day"
							variant="secondary"
							onPress={() => {
								dismiss()
								const changed = skipDay(preset, day)
								save(changed)
								// The first one has to close before another can open
								if (others.length)
									setTimeout(() => !stopped && show(changed, others), 500)
							}}
						/>
						<Design.AlertActionButton
							text="Remind me in 2 hours"
							variant="secondary"
							onPress={dismiss}
						/>
					</>
				}
			/>,
		)
	}

	const check = async () => {
		if (
			stopped ||
			checking ||
			AppState.currentState !== 'active' ||
			Date.now() < nextCheck
		)
			return

		const presets = getPresets().filter(
			preset => preset.remind && openDays(preset, getAhead()).length,
		)
		if (!presets.length) return

		checking = true
		nextCheck = Date.now() + CheckEvery
		try {
			for (const preset of presets) {
				const spawns = await readNow(preset.channelId)
				if (stopped) return
				const days = missingDays(preset, spawns, getAhead(), myId())
				debug.reminder = {
					hunt: preset.label,
					found: !!days,
					missing: days?.map(choice => dayLabel(choice.day)),
				}
				if (days?.length) {
					show(preset, days)
					return
				}
			}
		} catch (e) {
			debug.reminder = { error: String((e as { status?: number })?.status ?? e) }
		} finally {
			checking = false
		}
	}

	const first = setTimeout(check, FirstCheck)
	const timer = setInterval(check, Tick)
	let resumed: ReturnType<typeof setTimeout> | undefined
	const state = AppState.addEventListener('change', value => {
		clearTimeout(resumed)
		if (value === 'active') resumed = setTimeout(check, 3000)
	})

	return () => {
		stopped = true
		clearTimeout(first)
		clearTimeout(resumed)
		clearInterval(timer)
		state.remove()
		AlertActionCreators.dismissAlert(Key)
	}
}
