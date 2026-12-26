import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { useEffect, useRef, useState } from 'react'
import { myId } from './discord'
import { charactersOf, clock, dayOf, length, myBookings, plain } from './free'
import { forget, getAreas, isClaims, MaxChannels, openChannel, scan } from './scan'
import { ScrollSheet } from './scroll'
import type { Preset } from './booking'
import type { FinderProps } from './finder'
import type { MyBooking } from './free'
import type { Channel, Scan } from './scan'

type Props = Pick<
	FinderProps,
	'guildId' | 'savedAreas' | 'savedFavourites' | 'bookedIn' | 'sheetKey' | 'back'
> & { presets: Preset[] }

/** Everything you have booked */
export function MyBookings({
	guildId,
	presets,
	savedAreas,
	savedFavourites,
	bookedIn,
	sheetKey,
	back,
}: Props) {
	const [everywhere, setEverywhere] = useState(false)
	const [done, setDone] = useState(0)
	const [total, setTotal] = useState(0)
	const [found, setFound] = useState<Scan>()
	const [busy, setBusy] = useState(false)

	// Closing the menu stops it
	const stopped = useRef(false)

	const channelsFor = (everywhere: boolean) => {
		const usual = [
			...presets.map(({ channelId }) => channelId),
			...bookedIn(),
			...savedFavourites().map(({ channelId }) => channelId),
		]
		const all = getAreas(guildId)
		const saved = all.some(isClaims)
			? all.map(({ id }) => id)
			: (savedAreas() ?? [])
		// Without any picked, the categories you book in
		const areas = saved.length
			? saved
			: all
					.filter(({ channels }) =>
						channels.some(({ id }) => usual.indexOf(id) !== -1),
					)
					.map(({ id }) => id)
		return all.reduce<Channel[]>(
			(list, area) =>
				list.concat(
					area.channels.filter(
						({ id }) =>
							usual.indexOf(id) !== -1 ||
							(everywhere && areas.indexOf(area.id) !== -1),
					),
				),
			[],
		)
	}

	const start = async (everywhere: boolean) => {
		if (busy) return
		const channels = channelsFor(everywhere)
		setEverywhere(everywhere)
		setTotal(Math.min(channels.length, MaxChannels))
		setDone(0)
		setFound(undefined)
		setBusy(true)
		// Only a few, so always the latest
		if (!everywhere) forget(channels.map(({ id }) => id))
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

	useEffect(() => {
		start(false)
		return () => {
			stopped.current = true
		}
	}, [])

	const now = Date.now() / 1000
	const mine = myBookings(found?.spawns ?? [], {
		id: myId(),
		characters: charactersOf(presets),
	})
	const days: { label: string; bookings: MyBooking[] }[] = []
	for (const booking of mine) {
		const label = dayOf(booking.start)
		const last = days[days.length - 1]
		if (last?.label === label) last.bookings.push(booking)
		else days.push({ label, bookings: [booking] })
	}

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title="My bookings"
					subtitle={
						busy ? `Checking ${done} of ${total}…` : `${mine.length} coming up`
					}
				/>
			}
		>
			{days.map(({ label, bookings }) => (
				<Design.TableRowGroup key={label} title={label}>
					{bookings.map(({ start, end, player, spawn }) => (
						<Design.TableRow
							key={`${spawn.channelId}${spawn.name}${start}`}
							label={`${clock(start)}–${clock(end)}  ${spawn.name}`}
							subLabel={[
								start <= now ? '🔴 Now' : start - now < 86400 ? `In ${length(start - now)}` : '',
								plain(player),
								`#${spawn.channelName}`,
							]
								.filter(Boolean)
								.join(' · ')}
							arrow
							onPress={() => {
								ActionSheetActionCreators.hideActionSheet(sheetKey)
								openChannel(guildId, spawn.channelId)
							}}
						/>
					))}
				</Design.TableRowGroup>
			))}
			{!busy && !mine.length && (
				<Design.Text variant="text-md/normal">
					{everywhere
						? 'No bookings found.'
						: 'No bookings found in the channels you usually book in.'}
				</Design.Text>
			)}
			{!!found?.failed && !busy && (
				<Design.Text variant="text-sm/normal">
					{`${found.failed} of ${total} channels couldn't be read, so some may be missing.`}
				</Design.Text>
			)}
			<Design.Button
				text="Check again"
				loading={busy}
				disabled={busy}
				onPress={() => {
					if (everywhere) forget()
					start(everywhere)
				}}
			/>
			{!everywhere && channelsFor(true).length > channelsFor(false).length && (
				<Design.Button
					text="Look in every spawn channel"
					variant="secondary"
					disabled={busy}
					onPress={() => start(true)}
				/>
			)}
			<Design.Button text="Back" variant="secondary" onPress={back} />
		</ScrollSheet>
	)
}
