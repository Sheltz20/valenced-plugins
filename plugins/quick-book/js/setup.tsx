import {
	ActionSheetActionCreators,
	AlertActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useEffect, useRef, useState } from 'react'
import {
	huntOf,
	MaxPresets,
	simple,
	timeLabel,
	usualTimes,
	weekdayName,
	withTimes,
} from './booking'
import { findBookCommand, presetFromForm } from './commands'
import { currentGuild, debug, debugText, toast } from './discord'
import { charactersOf } from './free'
import { getAreas, isClaims, MaxChannels, scan } from './scan'
import { ScrollSheet } from './scroll'
import { ChoiceSteppers, Stepper } from './stepper'
import type { Preset, Times } from './booking'
import type { BookCommand } from './commands'
import type { Favourite } from './finder'
import type { Channel } from './scan'

const SheetKey = 'dev.tibiavision.quick-book.setup'
const AlertKey = 'dev.tibiavision.quick-book.welcome'
/** So one menu has closed before the next opens */
const Gap = 400
const MaxHours = 336
const MondayFirst = [1, 2, 3, 4, 5, 6, 0]
const DefaultTimes = { start: 18 * 60, duration: 120 }

export interface SetupEnv {
	getPresets(): Preset[]
	savePresets(presets: Preset[]): void
	getAhead(): number
	setAhead(hours: number): void
	getAreas(guildId: string): string[] | undefined
	saveAreas(guildId: string, areas: string[]): void
	getFavourites(guildId: string): Favourite[]
	saveFavourites(guildId: string, favourites: Favourite[]): void
	finish(): void
	openMenu(guildId: string, page?: 'now'): void
}

let env: SetupEnv | undefined

export function configureSetup(value: SetupEnv) {
	env = value
	return () => {
		env = undefined
		AlertActionCreators.dismissAlert(AlertKey)
	}
}

type Step = 'you' | 'areas' | 'spawns' | 'times' | 'remind' | 'done'
const Titles: Record<Step, string> = {
	you: 'Set up Quick Book',
	areas: 'Where are the spawns?',
	spawns: 'What do you hunt?',
	times: 'When do you hunt?',
	remind: 'Reminders',
	done: "You're all set",
}

const close = () => ActionSheetActionCreators.hideActionSheet(SheetKey)

function Paragraph({ children }: { children: string }) {
	return <Design.Text variant="text-md/normal">{children}</Design.Text>
}

const same = (a: Favourite, b: Favourite) =>
	a.channelId === b.channelId && simple(a.name) === simple(b.name)

function Setup({ env, presetId }: { env: SetupEnv; presetId?: string }) {
	// Changes one saved hunt, or adds new ones
	const [editing] = useState(() =>
		env.getPresets().find(({ id }) => id === presetId),
	)
	const guildId = editing?.guildId ?? currentGuild() ?? ''
	const [areas] = useState(() => (guildId ? getAreas(guildId) : []))
	const known = areas.some(isClaims)
	const steps: Step[] = editing
		? ['times', 'remind', 'done']
		: known
			? ['you', 'spawns', 'times', 'remind', 'done']
			: ['you', 'areas', 'spawns', 'times', 'remind', 'done']
	const [step, setStep] = useState<Step>(steps[0]!)

	/** `undefined` while looking, `null` if there isn't one */
	const [command, setCommand] = useState<BookCommand | null>()
	const [character, setCharacter] = useState(
		() => charactersOf(env.getPresets())[0] ?? '',
	)
	const [ahead, setAhead] = useState(env.getAhead)
	const [pickedAreas, setPickedAreas] = useState<string[]>(
		() => env.getAreas(guildId) ?? [],
	)

	const [spawns, setSpawns] = useState<(Favourite & { channelName: string })[]>([])
	const [progress, setProgress] = useState<string>()
	const [search, setSearch] = useState('')
	const [picked, setPicked] = useState<Favourite[]>([])

	const [usual, setUsual] = useState<Times>(() =>
		editing ? usualTimes(editing) : DefaultTimes,
	)
	const [byWeekday, setByWeekday] = useState<Record<string, Times>>(
		editing?.byWeekday ?? {},
	)
	const [weekday, setWeekday] = useState<number>()
	const [reminded, setReminded] = useState<Favourite[]>([])
	const [remindEditing, setRemindEditing] = useState(!!editing?.remind)

	// Closing the menu, or having picked enough, stops the search
	const stopped = useRef(false)
	useEffect(() => {
		if (!editing)
			if (guildId)
				findBookCommand(guildId).then(found => {
					if (!stopped.current) setCommand(found ?? null)
				})
			else setCommand(null)
		return () => {
			stopped.current = true
		}
	}, [])

	const go = (by: number) => setStep(steps[steps.indexOf(step) + by]!)

	const loadSpawns = async () => {
		const channels = areas
			.filter(({ id }) => known || pickedAreas.indexOf(id) !== -1)
			.reduce<Channel[]>((list, area) => list.concat(area.channels), [])
		const total = Math.min(channels.length, MaxChannels)
		const show = (found: { spawns: typeof spawns }) =>
			setSpawns(
				found.spawns.map(({ channelId, channelName, name }) => ({
					channelId,
					channelName,
					name,
				})),
			)
		setProgress(`Loading spawns, 0 of ${total} channels…`)
		const result = await scan(
			channels,
			(done, found) => {
				if (stopped.current) return
				setProgress(`Loading spawns, ${done} of ${total} channels…`)
				show(found)
			},
			() => stopped.current,
		)
		if (stopped.current) return
		show(result)
		setProgress(undefined)
	}

	const finish = () => {
		const all = env.getPresets()
		if (editing)
			env.savePresets(
				all.map(preset =>
					preset.id === editing.id
						? {
								...preset,
								body: withTimes(preset.body, usual),
								byWeekday,
								remind: remindEditing,
							}
						: preset,
				),
			)
		else {
			const times = usual as Required<Times>
			let presets = all
			for (const spawn of picked) {
				const made = presetFromForm(
					command!,
					guildId,
					spawn,
					character.trim(),
					times,
					Math.floor(ahead / 24),
				)
				const old = presets.find(preset => huntOf(preset) === huntOf(made))
				const changed = {
					...(old
						? { ...old, body: withTimes(old.body, times) }
						: made),
					byWeekday,
					remind: reminded.some(other => same(other, spawn)),
				}
				presets = old
					? presets.map(preset => (preset === old ? changed : preset))
					: [...presets, changed]
			}
			env.savePresets(presets.slice(-MaxPresets))
			const starred = env.getFavourites(guildId)
			env.saveFavourites(guildId, [
				...starred,
				...picked
					.filter(spawn => !starred.some(other => same(other, spawn)))
					.map(({ channelId, name }) => ({ channelId, name })),
			])
			if (!known) env.saveAreas(guildId, pickedAreas)
		}
		env.setAhead(ahead)
		env.finish()
	}

	const next = () => {
		if (step === 'remind') finish()
		const following = steps[steps.indexOf(step) + 1]
		if (following === 'spawns' && !spawns.length) loadSpawns()
		go(1)
	}

	const canGoOn =
		step === 'you'
			? !!command && character.trim().length > 1
			: step === 'areas'
				? pickedAreas.length > 0
				: step === 'spawns'
					? picked.length > 0
					: true

	const aheadStepper = () => {
		const shift = (by: number) => () =>
			setAhead(Math.max(1, Math.min(MaxHours, ahead + by)))
		return (
			<Stepper
				label={`Hours ahead you can book: ${ahead}`}
				steps={[
					['−24', shift(-24), ahead <= 1],
					['−1', shift(-1), ahead <= 1],
					['+1', shift(1), ahead >= MaxHours],
					['+24', shift(24), ahead >= MaxHours],
				]}
			/>
		)
	}

	const page = () => {
		// Nothing to fill in, so it has to learn from a real one
		if (step === 'you' && command === null)
			return (
				<>
					<Paragraph>
						{'I couldn\'t find a booking bot I can fill in for you in this server.\n\nIf you book in another server, open a channel there first, then tap the Quick Book button.'}
					</Paragraph>
					<Paragraph>
						{'If this is the right server, send one normal /book here instead. It\'s saved, and the setup carries on from there.'}
					</Paragraph>
					<Design.Button text="Close" onPress={close} />
					<Design.TableRowGroup title="Still not working?">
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

		if (step === 'you')
			return (
				<>
					<Paragraph>
						{'Book your hunts in a couple of taps, see all your bookings, and find out which spawns are free. Nothing gets booked during setup.'}
					</Paragraph>
					<Design.TextInput
						label="Your character's name, exactly as in Tibia"
						placeholder="Character name"
						value={character}
						onChange={setCharacter}
					/>
					{aheadStepper()}
					<Paragraph>
						{command ? '✅ Booking bot found' : 'Looking for the booking bot…'}
					</Paragraph>
				</>
			)

		if (step === 'areas')
			return (
				<>
					<Paragraph>
						{'Tick the categories with spawn channels in them.'}
					</Paragraph>
					<Design.TableRowGroup>
						{areas.map(({ id, name, channels }) => (
							<Design.TableRow
								key={id}
								label={`${pickedAreas.indexOf(id) !== -1 ? '✅' : '⬜'} ${name}`}
								subLabel={`${channels.length} channel${channels.length === 1 ? '' : 's'}`}
								onPress={() =>
									setPickedAreas(
										pickedAreas.indexOf(id) !== -1
											? pickedAreas.filter(other => other !== id)
											: [...pickedAreas, id],
									)
								}
							/>
						))}
					</Design.TableRowGroup>
				</>
			)

		if (step === 'spawns') {
			const wanted = simple(search)
			const isPicked = (spawn: Favourite) =>
				picked.some(other => same(other, spawn))
			const shown = spawns.filter(
				spawn =>
					!wanted ||
					simple(spawn.name).indexOf(wanted) !== -1 ||
					simple(spawn.channelName).indexOf(wanted) !== -1,
			)
			return (
				<>
					<Paragraph>
						{`Tap the spawns you hunt, up to ${MaxPresets}. They're saved as favourites too.`}
					</Paragraph>
					<Design.TextInput
						label="Search"
						placeholder="Spawn or channel name"
						value={search}
						onChange={setSearch}
					/>
					{!!progress && <Paragraph>{progress}</Paragraph>}
					{picked.length > 0 && (
						<Paragraph>
							{`Picked: ${picked.map(({ name }) => name).join(', ')}`}
						</Paragraph>
					)}
					{shown.length > 0 && (
						<Design.TableRowGroup>
							{shown.map((spawn, i) => (
								<Design.TableRow
									key={`${spawn.channelId}${i}`}
									label={`${isPicked(spawn) ? '✅' : '⬜'} ${spawn.name}`}
									subLabel={`#${spawn.channelName}`}
									onPress={() => {
										if (isPicked(spawn))
											setPicked(picked.filter(other => !same(other, spawn)))
										else if (picked.length < MaxPresets)
											setPicked([...picked, spawn])
										else toast(`That's ${MaxPresets}, the most it can save.`, true)
									}}
								/>
							))}
						</Design.TableRowGroup>
					)}
					{!progress && !shown.length && (
						<Paragraph>{'No spawns found.'}</Paragraph>
					)}
				</>
			)
		}

		if (step === 'times') {
			const label = (times: Times) =>
				editing
					? timeLabel(editing, { day: 0, ...times })
					: timeLabel({ body: { data: {} } } as Preset, { day: 0, ...times })
			if (usual.start === undefined)
				return (
					<Paragraph>
						{'You can change the time each time you book.'}
					</Paragraph>
				)
			return (
				<>
					<Paragraph>
						{editing
							? `For ${editing.label}.`
							: picked.length > 1
								? `For ${picked.length} spawns. You can give each one its own time later, in the plugin's settings.`
								: `For ${picked[0]?.name}.`}
					</Paragraph>
					<Design.Text variant="text-lg/semibold">Usual time</Design.Text>
					<ChoiceSteppers
						choice={{ day: 0, ...usual }}
						change={change => setUsual({ ...usual, ...change })}
					/>
					<Design.Text variant="text-lg/semibold">
						Different on some days?
					</Design.Text>
					<Paragraph>{'Tap a day to change it. Otherwise tap Next.'}</Paragraph>
					{MondayFirst.map(day => {
						const own = byWeekday[day]
						const times = own ?? usual
						return (
							<Design.Stack key={day} spacing={12}>
								<Design.TableRowGroup>
									<Design.TableRow
										label={`${own ? '⭐ ' : ''}${weekdayName(day)}`}
										subLabel={`${label(times)}${own ? '' : ' · usual'}`}
										onPress={() =>
											setWeekday(weekday === day ? undefined : day)
										}
									/>
								</Design.TableRowGroup>
								{/* Right under the day, so it's clear what it changes */}
								{weekday === day && (
									<>
										<ChoiceSteppers
											choice={{ day: 0, ...times }}
											change={change =>
												setByWeekday({
													...byWeekday,
													[day]: {
														start: times.start,
														duration: times.duration,
														...change,
													},
												})
											}
										/>
										{!!own && (
											<Design.Button
												size="sm"
												variant="secondary"
												text="Back to the usual time"
												onPress={() => {
													const rest = { ...byWeekday }
													delete rest[day]
													setByWeekday(rest)
												}}
											/>
										)}
									</>
								)}
							</Design.Stack>
						)
					})}
				</>
			)
		}

		if (step === 'remind')
			return (
				<>
					<Paragraph>
						{'Want a reminder when a slot can be booked and you haven\'t yet? It pops up while Discord is open. Only turn it on for hunts you do every day.'}
					</Paragraph>
					{!!editing && aheadStepper()}
					<Design.TableRowGroup>
						{editing ? (
							<Design.TableSwitchRow
								label={editing.label}
								value={remindEditing}
								onValueChange={setRemindEditing}
							/>
						) : (
							picked.map(spawn => (
								<Design.TableSwitchRow
									key={`${spawn.channelId}${spawn.name}`}
									label={spawn.name}
									value={reminded.some(other => same(other, spawn))}
									onValueChange={(on: boolean) =>
										setReminded(
											on
												? [...reminded, spawn]
												: reminded.filter(other => !same(other, spawn)),
										)
									}
								/>
							))
						)}
					</Design.TableRowGroup>
				</>
			)

		return (
			<>
				<Paragraph>
					{'Tap the Quick Book button by the chat box in this server to:\n\n• book a hunt, with the time already filled in\n• see everything you have booked\n• find free spawns, and tap one to book it'}
				</Paragraph>
				<Paragraph>
					{'Any other hunt you /book is saved too. Check the bot\'s reply the first time you book.'}
				</Paragraph>
				<Design.Button
					text="Book a hunt"
					onPress={() => {
						close()
						setTimeout(() => env.openMenu(guildId), Gap)
					}}
				/>
				<Design.Button
					text="See what's free now"
					variant="secondary"
					onPress={() => {
						close()
						setTimeout(() => env.openMenu(guildId, 'now'), Gap)
					}}
				/>
				<Design.Button text="Done" variant="secondary" onPress={close} />
			</>
		)
	}

	const failed = step === 'you' && command === null
	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title={Titles[step]}
					subtitle={
						step === 'done' || failed
							? undefined
							: `Step ${steps.indexOf(step) + 1} of ${steps.length - 1}`
					}
				/>
			}
		>
			{page()}
			{step !== 'done' && !failed && (
				<Design.Button
					text={step === 'remind' ? 'Finish' : 'Next'}
					disabled={!canGoOn}
					onPress={next}
				/>
			)}
			{step !== 'done' && step !== steps[0] && (
				<Design.Button text="Back" variant="secondary" onPress={() => go(-1)} />
			)}
		</ScrollSheet>
	)
}

/** Opens the walkthrough. With a saved hunt, only its times and reminder are asked. */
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
