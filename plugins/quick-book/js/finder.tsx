import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { ScrollSheet } from './scroll'
import { useEffect, useRef, useState } from 'react'
import { Pressable } from 'react-native'
import { choiceFor, simple } from './booking'
import { BookSpawn } from './book-spawn'
import { checkNow, checkSpawns, nowChoice, rangeOf } from './free'
import { currentArea, forget, getAreas, isClaims, MaxChannels, openChannel, scan } from './scan'
import { ChoiceSteppers } from './stepper'
import type { Choice, Preset } from './booking'
import type { Result, Spawn } from './free'
import type { Scan } from './scan'

/** A starred spawn */
export interface Favourite {
	channelId: string
	name: string
}

export interface FinderProps {
	guildId: string
	/** The hunt whose times are used to start with */
	preset?: Preset
	/** Read when the search opens, as they can change while the menu is open */
	savedAreas(): string[] | undefined
	saveAreas(areas: string[]): void
	savedFavourites(): Favourite[]
	/** Channels you've booked in */
	bookedIn(): string[]
	saveFavourites(favourites: Favourite[]): void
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
	savedAreas,
	saveAreas,
	savedFavourites,
	saveFavourites,
	sheetKey,
	live: startLive,
	back,
}: FinderProps) {
	const [all] = useState(() => getAreas(guildId))
	// Then there's nothing to pick
	const known = all.some(isClaims)
	const [picked, setPicked] = useState<string[]>(() => {
		if (known) return all.map(({ id }) => id)
		const saved = (savedAreas() ?? []).filter(id => all.some(a => a.id === id))
		return saved.length ? saved : [currentArea()]
	})
	const [favourites, setFavourites] = useState(savedFavourites)
	// Not switched on by the first star, or there'd be no list to pick more from
	const [starredOnly, setStarredOnly] = useState(favourites.length > 0)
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

	type Channels = (typeof all)[number]['channels']
	const channelsOf = (areas: typeof all) =>
		areas.reduce<Channels>((list, area) => list.concat(area.channels), [])

	const isStarred = ({ channelId, name }: Favourite) =>
		favourites.some(
			f => f.channelId === channelId && simple(f.name) === simple(name),
		)
	const starred = starredOnly && favourites.length > 0

	const channelsFor = (starred: boolean) =>
		starred
			? channelsOf(all).filter(({ id }) =>
					favourites.some(({ channelId }) => channelId === id),
				)
			: channelsOf(all.filter(area => picked.indexOf(area.id) !== -1))
	const channels = channelsFor(starred)
	const total = Math.min(channels.length, MaxChannels)

	const start = async (channels: Channels) => {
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
		if (startLive && total) start(channels)
	}, [])

	const toggle = (id: string) => {
		const next = picked.indexOf(id) !== -1 ? picked.filter(p => p !== id) : [...picked, id]
		setPicked(next)
		saveAreas(next)
	}

	const toggleStar = ({ channelId, name }: Favourite) => {
		const spawn = { channelId, name }
		const next = isStarred(spawn)
			? favourites.filter(
					f => !(f.channelId === channelId && simple(f.name) === simple(name)),
				)
			: [...favourites, spawn]
		setFavourites(next)
		saveFavourites(next)
	}

	const range = rangeOf(choice)
	const passed = !live && range.to <= Date.now() / 1000
	const spawns = (found?.spawns ?? []).filter(
		spawn => !starred || isStarred(spawn),
	)
	const checked = passed
		? []
		: live
			? checkNow(spawns)
			: checkSpawns(spawns, range)
	// Starred ones first, each in the order they were in
	const results = checked
		.filter(({ spawn }) => isStarred(spawn))
		.concat(checked.filter(({ spawn }) => !isStarred(spawn)))
	const row = ({ spawn, detail, free }: Result, i: number) => (
		<Design.TableRow
			key={`${spawn.channelId}${i}`}
			label={spawn.name}
			subLabel={`#${spawn.channelName} · ${detail}`}
			trailing={
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`${isStarred(spawn) ? 'Unstar' : 'Star'} ${spawn.name}`}
					hitSlop={12}
					style={{ paddingHorizontal: 8, paddingVertical: 4 }}
					onPress={() => toggleStar(spawn)}
				>
					<Design.Text variant="text-lg/semibold">
						{isStarred(spawn) ? '⭐' : '☆'}
					</Design.Text>
				</Pressable>
			}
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
					title={`${starred ? '⭐ ' : ''}${live ? 'Currently free' : "What's free?"}`}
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
						start(channels)
					}}
				/>
				{favourites.length > 0 && (
					<Design.Button
						text={starred ? 'Search all spawns' : `Only my favourites (${favourites.length})`}
						variant="secondary"
						disabled={busy}
						onPress={() => {
							setStarredOnly(!starred)
							const next = channelsFor(!starred)
							if (next.length) start(next)
						}}
					/>
				)}
				<Design.Button
					text={live ? 'Pick a day and time instead' : 'Currently free'}
					variant="secondary"
					disabled={busy}
					onPress={() => {
						setLive(!live)
						// Channels read in the last few minutes aren't read again
						if (!live && total) start(channels)
					}}
				/>
				{passed && (
					<Design.Text variant="text-sm/normal">That time has passed.</Design.Text>
				)}
				{found && !busy && !favourites.length && (
					<Design.Text variant="text-sm/normal">
						Tap ☆ on the spawns you hunt, and only those are checked next time.
					</Design.Text>
				)}
				{free.length > 0 && (
					<Design.TableRowGroup title={`🟢 Free (${free.length})${preset ? ' · tap to book' : ''}`}>
						{free.map(row)}
					</Design.TableRowGroup>
				)}
				{taken.length > 0 && !starred && (
					<Design.TableRowGroup>
						<Design.TableRow
							label={`🔴 ${showTaken ? 'Hide' : 'Show'} taken (${taken.length})`}
							onPress={() => setShowTaken(!showTaken)}
						/>
					</Design.TableRowGroup>
				)}
				{(showTaken || starred) && taken.length > 0 && (
					<Design.TableRowGroup title={starred ? `🔴 Taken (${taken.length})` : undefined}>{taken.map(row)}</Design.TableRowGroup>
				)}
				{found && !busy && !spawns.length && (
					<Design.Text variant="text-sm/normal">
						{starred
							? "Your favourites weren't found. Search all spawns and star them again."
							: 'No booking messages found in those channels.'}
					</Design.Text>
				)}
				{!!found?.failed && !busy && (
					<Design.Text variant="text-sm/normal">
						{`${count(found.failed)} couldn't be read.`}
					</Design.Text>
				)}
				{known && !starred && channels.length > MaxChannels && (
					<Design.Text variant="text-sm/normal">
						{`Only the first ${MaxChannels} of ${channels.length} channels are checked. Star your spawns to always include them.`}
					</Design.Text>
				)}
				{!busy && !starred && !known && (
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
