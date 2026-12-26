import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { recheckSoon } from './reminder'
import { ScrollSheet } from './scroll'
import { useState } from 'react'
import {
	choiceFor,
	dayLabel,
	defaultChoice,
	isUsual,
	optionOf,
	setWeekday,
	timeLabel,
	weekdayName,
	weekdayOf,
	weekLabel,
} from './booking'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { bookPreset, debug, debugText, toast } from './discord'
import { Finder } from './finder'
import { MyBookings } from './mine'
import { ChoiceSteppers } from './stepper'
import type { Choice, Preset } from './booking'
import type { FinderProps } from './finder'

const SheetKey = 'dev.tibiavision.quick-book'

interface SheetProps {
	presets: Preset[]
	save(preset: Preset): void
	/** Opens on this hunt and day */
	start?: { id: string; day: number }
	/** Opens straight on this search */
	page?: 'now'
	finder: Omit<FinderProps, 'back' | 'live' | 'preset' | 'sheetKey'>
}

function QuickBookSheet({ presets: initial, save, start, page, finder }: SheetProps) {
	const [presets, setPresets] = useState(initial)
	const [preset, setPreset] = useState<Preset | undefined>(
		start
			? presets.find(({ id }) => id === start.id)
			: presets.length === 1
				? presets[0]
				: undefined,
	)
	const [choice, setChoice] = useState<Choice>(
		preset
			? start
				? choiceFor(preset, start.day)
				: defaultChoice(preset)
			: { day: 0 },
	)
	const [busy, setBusy] = useState(false)
	const [finding, setFinding] = useState<'now' | 'time' | 'mine' | undefined>(
		page,
	)
	const change = (change: Partial<Choice>) =>
		setChoice(choice => ({ ...choice, ...change }))

	if (finding === 'mine')
		return (
			<MyBookings
				{...finder}
				presets={presets}
				sheetKey={SheetKey}
				back={() => setFinding(undefined)}
			/>
		)

	if (finding)
		return (
			<Finder
				{...finder}
				preset={preset ?? presets[0]}
				sheetKey={SheetKey}
				live={finding === 'now'}
				back={() => setFinding(undefined)}
			/>
		)

	const find = (
		<Design.TableRowGroup>
			<Design.TableRow
				label="📅 My bookings"
				subLabel="Everything you have coming up"
				arrow
				onPress={() => setFinding('mine')}
			/>
			<Design.TableRow
				label="🟢 Currently free"
				subLabel="Check which spawns are free right now"
				arrow
				onPress={() => setFinding('now')}
			/>
			<Design.TableRow
				label="Free at another time"
				subLabel="Pick a day and time to check"
				arrow
				onPress={() => setFinding('time')}
			/>
		</Design.TableRowGroup>
	)

	if (!presets.length)
		return (
			<ScrollSheet
				header={<Design.BottomSheetTitleHeader title="Quick Book" />}
			>
				<Design.TableRowGroup>
					<Design.TableRow
						label="Nothing saved yet"
						subLabel="Send one normal /book and it's saved here."
					/>
					<Design.TableRow
						label="Already sent one? Copy debug info"
						subLabel={`${debug.hooked ? 'Watching for /book' : 'NOT watching for /book'} · last command seen: ${debug.lastName ?? 'none'}`}
						onPress={() => {
							Clipboard.setString(debugText())
							toast('Debug info copied')
						}}
					/>
				</Design.TableRowGroup>
				{find}
			</ScrollSheet>
		)

	if (!preset)
		return (
			<ScrollSheet
				header={<Design.BottomSheetTitleHeader title="Quick Book" />}
			>
				<Design.TableRowGroup>
					{presets.map(preset => (
						<Design.TableRow
							key={preset.id}
							label={preset.label}
							subLabel={[
								weekLabel(preset),
								optionOf(preset.body, 'character'),
							]
								.filter(Boolean)
								.join(' · ')}
							arrow
							onPress={() => {
								setPreset(preset)
								setChoice(defaultChoice(preset))
							}}
						/>
					))}
				</Design.TableRowGroup>
				{find}
			</ScrollSheet>
		)

	const { day } = choice
	const character = optionOf(preset.body, 'character')

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title={preset.label}
					subtitle={character ? String(character) : undefined}
				/>
			}
		>
			<Design.Stack spacing={20}>
				{find}
				<ChoiceSteppers
					choice={choice}
					preset={preset}
					setDay={day => setChoice(choiceFor(preset, day))}
					change={change}
				/>
				<Design.Button
					text={`Book ${dayLabel(day)}, ${timeLabel(preset, choice)}`}
					loading={busy}
					disabled={busy}
					onPress={async () => {
						if (busy) return
						setBusy(true)
						if (await bookPreset(preset, choice)) {
							recheckSoon()
							ActionSheetActionCreators.hideActionSheet(SheetKey)
						} else setBusy(false)
					}}
				/>
				{!isUsual(preset, choice) && (
					<Design.Button
						text={`Always use ${timeLabel(preset, choice)} on ${weekdayName(weekdayOf(day))}s`}
						variant="secondary"
						disabled={busy}
						onPress={() => {
							const changed = setWeekday(preset, choice)
							setPreset(changed)
							setPresets(presets.map(p => (p.id === changed.id ? changed : p)))
							save(changed)
						}}
					/>
				)}
				{presets.length > 1 && (
					<Design.Button
						text="Back"
						variant="secondary"
						disabled={busy}
						onPress={() => setPreset(undefined)}
					/>
				)}
			</Design.Stack>
		</ScrollSheet>
	)
}

export function openSheet(props: SheetProps) {
	ActionSheetActionCreators.openLazy(
		Promise.resolve({ default: QuickBookSheet }),
		SheetKey,
		props,
	)
}
