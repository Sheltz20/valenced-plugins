import {
	ActionSheetActionCreators,
	AlertActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useState } from 'react'
import { optionOf, setTimes, timeLabel, timesOn, weekdayName } from './booking'
import { currentGuild, debug, debugText, toast } from './discord'
import { getAreas, isClaims } from './scan'
import { ScrollSheet } from './scroll'
import { ChoiceSteppers, Stepper } from './stepper'
import type { Preset } from './booking'

const SheetKey = 'dev.tibiavision.quick-book.setup'
const AlertKey = 'dev.tibiavision.quick-book.welcome'
/** So one menu has closed before the next opens */
const Gap = 400
const MaxHours = 336
const MondayFirst = [1, 2, 3, 4, 5, 6, 0]

export interface SetupEnv {
	getPresets(): Preset[]
	savePreset(preset: Preset): void
	getAhead(): number
	setAhead(hours: number): void
	getAreas(guildId: string): string[] | undefined
	saveAreas(guildId: string, areas: string[]): void
	finish(): void
	openFree(guildId: string): void
}

let env: SetupEnv | undefined

export function configureSetup(value: SetupEnv) {
	env = value
	return () => {
		env = undefined
		AlertActionCreators.dismissAlert(AlertKey)
	}
}

type Step = 'book' | 'times' | 'remind' | 'areas' | 'done'
const Titles: Record<Step, string> = {
	book: 'Welcome to Quick Book',
	times: 'When do you hunt?',
	remind: 'Reminders',
	areas: 'Where are the spawns?',
	done: "You're all set",
}

const close = () => ActionSheetActionCreators.hideActionSheet(SheetKey)

function Paragraph({ children }: { children: string }) {
	return <Design.Text variant="text-md/normal">{children}</Design.Text>
}

function Setup({ env, presetId }: { env: SetupEnv; presetId?: string }) {
	const [preset, setPreset] = useState(() =>
		env.getPresets().find(({ id }) => id === presetId),
	)
	const [step, setStep] = useState<Step>(preset ? 'times' : 'book')
	const [weekday, setWeekday] = useState(() => new Date().getDay())
	const [ahead, setAhead] = useState(env.getAhead)
	const [remind, setRemind] = useState(!!preset?.remind)

	const guildId = preset?.guildId ?? currentGuild() ?? ''
	const [areas] = useState(() => getAreas(guildId))
	// Nobody has to say where the spawns are if there's a category for them
	const steps: Step[] = areas.some(isClaims)
		? ['book', 'times', 'remind', 'done']
		: ['book', 'times', 'remind', 'areas', 'done']
	const last = steps[steps.length - 2]
	const [picked, setPicked] = useState<string[]>(() => {
		const saved = (env.getAreas(guildId) ?? []).filter(id =>
			areas.some(area => area.id === id),
		)
		// The category that was just booked in is a good guess
		return saved.length
			? saved
			: areas
					.filter(({ channels }) =>
						channels.some(({ id }) => id === preset?.channelId),
					)
					.map(({ id }) => id)
	})

	const save = (changed: Preset) => {
		setPreset(changed)
		env.savePreset(changed)
	}
	const go = (by: number) => setStep(steps[steps.indexOf(step) + by]!)

	const page = () => {
		if (step === 'book' || !preset)
			return (
				<>
					<Paragraph>
						{'Book your usual hunt in a couple of taps, see all your bookings, and find out which spawns are free.'}
					</Paragraph>
					<Paragraph>
						{'It learns from a real booking, so to start:\n\n1. Close this and open a spawn channel\n2. Send one normal /book for a hunt you want\n3. This comes back by itself for the rest'}
					</Paragraph>
					<Design.Button text="Got it" onPress={close} />
					{!!guildId && (
						<Design.Button
							text="Just show me free spawns"
							variant="secondary"
							onPress={() => {
								close()
								setTimeout(() => env.openFree(guildId), Gap)
							}}
						/>
					)}
					<Design.TableRowGroup title="Already sent a /book?">
						<Design.TableRow
							label="Copy debug info"
							subLabel={`${debug.hooked ? 'Watching for /book' : 'NOT watching for /book'} · last command seen: ${debug.lastName ?? 'none'}`}
							onPress={() => {
								Clipboard.setString(debugText())
								toast('Debug info copied')
							}}
						/>
					</Design.TableRowGroup>
				</>
			)

		if (step === 'times') {
			const times = timesOn(preset, weekday)
			const character = optionOf(preset.body, 'character')
			return (
				<>
					<Paragraph>
						{`✅ Saved: ${preset.label}${character ? ` for ${character}` : ''}`}
					</Paragraph>
					{times.start === undefined ? (
						<Paragraph>
							{'You can change the time each time you book.'}
						</Paragraph>
					) : (
						<>
							<Paragraph>
								{'If some days are at a different time, tap the day and change it. Otherwise just tap Next.'}
							</Paragraph>
							<Design.TableRowGroup>
								{MondayFirst.map(day => (
									<Design.TableRow
										key={day}
										label={`${day === weekday ? '✏️ ' : ''}${weekdayName(day)}`}
										subLabel={timeLabel(preset, {
											day: 0,
											...timesOn(preset, day),
										})}
										onPress={() => setWeekday(day)}
									/>
								))}
							</Design.TableRowGroup>
							<Design.Text variant="text-md/semibold">
								{`Change ${weekdayName(weekday)}`}
							</Design.Text>
							<ChoiceSteppers
								choice={{ day: 0, ...times }}
								preset={preset}
								change={change =>
									save(setTimes(preset, weekday, { ...times, ...change }))
								}
							/>
						</>
					)}
				</>
			)
		}

		if (step === 'remind') {
			const shift = (by: number) => () => {
				const hours = Math.max(1, Math.min(MaxHours, ahead + by))
				setAhead(hours)
				env.setAhead(hours)
			}
			return (
				<>
					<Paragraph>
						{'How far ahead does the bot let you book? It may not be the same for everyone, so check if you\'re not sure.'}
					</Paragraph>
					<Stepper
						label={`${ahead} hours ahead`}
						steps={[
							['−24', shift(-24), ahead <= 1],
							['−1', shift(-1), ahead <= 1],
							['+1', shift(1), ahead >= MaxHours],
							['+24', shift(24), ahead >= MaxHours],
						]}
					/>
					<Design.TableRowGroup>
						<Design.TableSwitchRow
							label="Remind me if it's not booked"
							subLabel={`For ${preset.label}, every day. Pops up while Discord is open, if the slot is still free.`}
							value={remind}
							onValueChange={setRemind}
						/>
					</Design.TableRowGroup>
				</>
			)
		}

		if (step === 'areas')
			return (
				<>
					<Paragraph>
						{'Tick the categories with spawn channels in them. Only those are checked when you look for free spawns.'}
					</Paragraph>
					<Design.TableRowGroup>
						{areas.map(({ id, name, channels }) => (
							<Design.TableRow
								key={id}
								label={`${picked.indexOf(id) !== -1 ? '✅' : '⬜'} ${name}`}
								subLabel={`${channels.length} channel${channels.length === 1 ? '' : 's'}`}
								onPress={() =>
									setPicked(
										picked.indexOf(id) !== -1
											? picked.filter(other => other !== id)
											: [...picked, id],
									)
								}
							/>
						))}
					</Design.TableRowGroup>
				</>
			)

		return (
			<>
				<Paragraph>
					{'Tap the Quick Book button by the chat box in this server to:\n\n• book your hunt again, with the time already filled in\n• see everything you have booked\n• find free spawns, and tap one to book it'}
				</Paragraph>
				<Paragraph>
					{'Tap ☆ on the spawns you like, and only those are checked next time. Every new hunt you /book is saved too.'}
				</Paragraph>
				<Design.Button
					text="See what's free now"
					onPress={() => {
						close()
						setTimeout(() => env.openFree(guildId), Gap)
					}}
				/>
				<Design.Button text="Done" variant="secondary" onPress={close} />
			</>
		)
	}

	const next = () => {
		// Kept even if it's off, so it doesn't turn on by itself later
		if (step === 'remind') save({ ...preset!, remind })
		if (step === 'areas') env.saveAreas(guildId, picked)
		if (step === last) env.finish()
		go(1)
	}
	const middle = !!preset && step !== 'book' && step !== 'done'

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title={Titles[preset ? step : 'book']}
					subtitle={
						step === 'done' ? undefined : `Step ${steps.indexOf(step) + 1} of ${steps.length - 1}`
					}
				/>
			}
		>
			{page()}
			{middle && (
				<Design.Button
					text={step === last ? 'Finish' : 'Next'}
					disabled={step === 'areas' && areas.length > 0 && !picked.length}
					onPress={next}
				/>
			)}
			{middle && step !== 'times' && (
				<Design.Button text="Back" variant="secondary" onPress={() => go(-1)} />
			)}
		</ScrollSheet>
	)
}

/** Opens the walkthrough, on the first page if there's no saved hunt to set up. */
export function runSetup(presetId?: string) {
	if (!env) return
	ActionSheetActionCreators.openLazy(
		Promise.resolve({ default: Setup }),
		SheetKey,
		{ env, presetId },
	)
}

/** Says hello after installing */
export function showWelcome() {
	AlertActionCreators.openAlert(
		AlertKey,
		<Design.AlertModal
			title="Quick Book is installed"
			content="Want to set it up? It takes about a minute."
			actions={
				<>
					<Design.AlertActionButton
						text="Set up"
						variant="primary"
						onPress={() => {
							AlertActionCreators.dismissAlert(AlertKey)
							setTimeout(() => runSetup(), Gap)
						}}
					/>
					<Design.AlertActionButton
						text="Later"
						variant="secondary"
						onPress={() => AlertActionCreators.dismissAlert(AlertKey)}
					/>
				</>
			}
		/>,
	)
}
