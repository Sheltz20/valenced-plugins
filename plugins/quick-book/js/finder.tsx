import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { ScrollSheet } from './scroll'
import { useEffect, useRef, useState } from 'react'
import { choiceFor } from './booking'
import { BookSpawn } from './book-spawn'
import { checkNow, checkSpawns, nowChoice, rangeOf } from './free'
import { currentArea, forget, getAreas, MaxChannels, openChannel, scan } from './scan'
import { ChoiceSteppers } from './stepper'
import type { Choice, Preset } from './booking'
import type { Result, Spawn } from './free'
import type { Scan } from './scan'

export interface FinderProps {
	guildId: string
	/** The hunt whose times are used to start with */
	preset?: Preset
	areas?: string[]
	saveAreas(areas: string[]): void
	sheetKey: string
	/** Starts with what's free at this moment */
	live: boolean
	back(): void
}

const count = (n: number) => `${n} channel${n === 1 ? '' : 's'}`

/** The current quarter of an hour */
function now(): Choice {
	const d = new Date()
	return {
		day: 0,
		start: d.getHours() * 60 + Math.floor(d.getMinutes() / 15) * 15,
		duration: 120,
	}
}

export function Finder({
	guildId,
	preset,
	areas: savedAreas,
	saveAreas,
	sheetKey,
	live: startLive,
	back,
}: FinderProps) {
	const [all] = useState(() => getAreas(guildId))
	const [picked, setPicked] = useState<string[]>(() => {
		const known = (savedAreas ?? []).filter(id => all.some(a => a.id === id))
		return known.length ? known : [currentArea()]
	})
	const [choice, setChoice] = useState<Choice>(() => {
		const start = preset && choiceFor(preset, preset.leadDays)
		return start?.start === undefined ? now() : { ...start, duration: start.duration ?? 120 }
	})
	const [live, setLive] = useState(startLive)
	const [done, setDone] = useState<number>()
	const [found, setFound] = useState<Scan>()
	const [busy, setBusy] = useState(false)
	const [chosen, setChosen] = useState<Spawn>()
	const [showTaken, setShowTaken] = useState(false)

	// Closing the menu stops it
	const stopped = useRef(false)
	useEffect(
		() => () => {
			stopped.current = true
		},
		[],
	)

	const channels = all
		.filter(area => picked.indexOf(area.id) !== -1)
		.reduce<(typeof all)[number]['channels']>(
			(list, area) => list.concat(area.channels),
			[],
		)
	const total = Math.min(channels.length, MaxChannels)

	const start = async () => {
		if (busy) return
		setBusy(true)
		setDone(0)
		setFound(undefined)
		const result = await scan(
			channels,
			(done, scan) => {
				if (stopped.current) return
				setDone(done)
				setFound(scan)
			},
			() => stopped.current,
		)
		if (stopped.current) return
		setFound(result)
		setBusy(false)
	}

	// "Currently free" needs no more taps
	useEffect(() => {
		if (startLive && total) start()
	}, [])

	const toggle = (id: string) => {
		const next = picked.indexOf(id) !== -1 ? picked.filter(p => p !== id) : [...picked, id]
		setPicked(next)
		saveAreas(next)
	}

	const range = rangeOf(choice)
	const passed = !live && range.to <= Date.now() / 1000
	const results =
		!found || passed
			? []
			: live
				? checkNow(found.spawns)
				: checkSpawns(found.spawns, range)
	const row = ({ spawn, detail, free }: Result, i: number) => (
		<Design.TableRow
			key={`${spawn.channelId}${i}`}
			label={spawn.name}
			subLabel={`#${spawn.channelName} · ${detail}`}
			arrow={free && !!preset}
			onPress={() => {
				// A saved booking is needed for the character and the command itself
				if (free && preset) {
					setChosen(spawn)
					return
				}
				ActionSheetActionCreators.hideActionSheet(sheetKey)
				openChannel(guildId, spawn.channelId)
			}}
		/>
	)
	const free = results.filter(result => result.free)
	const taken = results.filter(result => !result.free)

	if (chosen && preset)
		return (
			<BookSpawn
				guildId={guildId}
				spawn={chosen}
				preset={preset}
				initial={live ? nowChoice(chosen) : choice}
				sheetKey={sheetKey}
				back={() => setChosen(undefined)}
			/>
		)

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title={live ? 'Currently free' : "What's free?"}
					subtitle={
						busy
							? `Checking ${done} of ${total}…`
							: found
								? `${free.length} free, ${taken.length} taken`
								: undefined
					}
				/>
			}
		>
			<Design.Stack spacing={20}>
				{!live && (
					<ChoiceSteppers
						choice={choice}
						setDay={day =>
							setChoice(
								preset && preset.byWeekday
									? { ...choiceFor(preset, day) }
									: { ...choice, day },
							)
						}
						change={change => setChoice({ ...choice, ...change })}
					/>
				)}
				<Design.Button
					text={found ? 'Check again' : `Check ${count(total)}`}
					loading={busy}
					disabled={busy || !total}
					onPress={() => {
						if (found) forget()
						start()
					}}
				/>
				<Design.Button
					text={live ? 'Pick a day and time instead' : 'Currently free'}
					variant="secondary"
					disabled={busy}
					onPress={() => {
						setLive(!live)
						// Channels read in the last few minutes aren't read again
						if (!live && total) start()
					}}
				/>
				{passed && (
					<Design.Text variant="text-sm/normal">That time has passed.</Design.Text>
				)}
				{free.length > 0 && (
					<Design.TableRowGroup title={`🟢 Free (${free.length})${preset ? ' · tap to book' : ''}`}>
						{free.map(row)}
					</Design.TableRowGroup>
				)}
				{taken.length > 0 && (
					<Design.TableRowGroup>
						<Design.TableRow
							label={`🔴 ${showTaken ? 'Hide' : 'Show'} taken (${taken.length})`}
							onPress={() => setShowTaken(!showTaken)}
						/>
					</Design.TableRowGroup>
				)}
				{showTaken && taken.length > 0 && (
					<Design.TableRowGroup>{taken.map(row)}</Design.TableRowGroup>
				)}
				{found && !busy && !found.spawns.length && (
					<Design.Text variant="text-sm/normal">
						No booking messages found in those channels.
					</Design.Text>
				)}
				{!!found?.failed && !busy && (
					<Design.Text variant="text-sm/normal">
						{`${count(found.failed)} couldn't be read.`}
					</Design.Text>
				)}
				{!busy && (
					<Design.TableRowGroup
						title="Where to look"
						description={
							channels.length > MaxChannels
								? `Only the first ${MaxChannels} channels are checked.`
								: undefined
						}
					>
						{all.map(area => (
							<Design.TableRow
								key={area.id}
								label={`${picked.indexOf(area.id) !== -1 ? '✓ ' : ''}${area.name}`}
								subLabel={count(area.channels.length)}
								onPress={() => toggle(area.id)}
							/>
						))}
					</Design.TableRowGroup>
				)}
				<Design.Button text="Back" variant="secondary" onPress={back} />
			</Design.Stack>
		</ScrollSheet>
	)
}
