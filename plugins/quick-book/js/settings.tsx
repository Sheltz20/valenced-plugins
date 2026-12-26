import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { optionOf, upgrade, weekLabel } from './booking'
import { debug, debugText, toast } from './discord'
import { DefaultDisplay } from './display'
import { runSetup } from './setup'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from '.'
import type { Preset } from './booking'

type Props = ComponentProps<PluginSettingsComponent<{ jsonStorage: Settings }>>

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: Props) {
	const [presets, setPresets] = useState<Preset[]>(
		(storage.use()?.presets ?? []).map(upgrade),
	)
	const display = { ...DefaultDisplay, ...storage.use()?.display }
	const [ahead, setAhead] = useState(String(storage.use()?.ahead ?? 51))
	// Starts from what's stored, as the walkthrough may have changed it since
	const update = (change: (presets: Preset[]) => Preset[]) => {
		const presets = change((storage.cache?.presets ?? []).map(upgrade) as Preset[])
		setPresets(presets)
		storage.set({ presets })
	}

	return (
		<ScrollView keyboardShouldPersistTaps="handled">
			<Page>
				<Design.TableRowGroup title="Saved bookings">
					<Design.TableRow
						label={
							presets.length ? `${presets.length} saved` : 'Nothing saved yet'
						}
						subLabel="Any hunt you /book is saved here too. The button by the chat box shows in servers with saved hunts."
					/>
					<Design.TableRow
						label={presets.length ? 'Add hunts' : 'Set up'}
						subLabel="Pick spawns and times. Open a channel in your booking server first."
						arrow
						onPress={() => runSetup()}
					/>
				</Design.TableRowGroup>
				{presets.map(preset => (
					<Design.Stack key={preset.id} spacing={8}>
						<Design.TextInput
							label={[
								weekLabel(preset),
								optionOf(preset.body, 'character'),
							]
								.filter(Boolean)
								.join(' · ')}
							value={preset.label}
							onChange={(label: string) =>
								update(presets =>
									presets.map(p => (p.id === preset.id ? { ...p, label } : p)),
								)
							}
						/>
						<Design.TableRowGroup>
							<Design.TableSwitchRow
								label="Remind me if it's not booked"
								value={!!preset.remind}
								onValueChange={(remind: boolean) =>
									update(presets =>
										presets.map(p => (p.id === preset.id ? { ...p, remind } : p)),
									)
								}
							/>
						</Design.TableRowGroup>
						<Design.Button
							text="Change times"
							size="sm"
							variant="secondary"
							onPress={() => runSetup(preset.id)}
						/>
						<Design.Button
							text="Remove"
							size="sm"
							variant="secondary"
							onPress={() => update(presets => presets.filter(p => p.id !== preset.id))}
						/>
					</Design.Stack>
				))}
				<Design.TextInput
					label="Hours ahead you can book"
					value={ahead}
					onChange={(text: string) => {
						setAhead(text)
						const hours = Number(text)
						if (hours > 0 && hours <= 336) storage.set({ ahead: hours })
					}}
				/>
				<Design.TableRowGroup
					title="Booking messages"
					description="Leave and reopen the channel to see changes."
				>
					<Design.TableSwitchRow
						label="Show as a timetable"
						value={display.tidy}
						onValueChange={(tidy: boolean) =>
							storage.set({ display: { tidy } })
						}
					/>
					<Design.TableSwitchRow
						label="Show free slots"
						value={display.showFree}
						disabled={!display.tidy}
						onValueChange={(showFree: boolean) =>
							storage.set({ display: { showFree } })
						}
					/>
					<Design.TableSwitchRow
						label="Show monster picture"
						subLabel="Turn off to give the text the full width"
						value={display.showPicture}
						disabled={!display.tidy}
						onValueChange={(showPicture: boolean) =>
							storage.set({ display: { showPicture } })
						}
					/>
				</Design.TableRowGroup>
				<Design.TableRowGroup title="Not working?">
					<Design.TableRow
						label="Copy debug info"
						subLabel={debug.hooked ? 'Watching for /book' : 'NOT watching for /book'}
						onPress={() => {
							Clipboard.setString(debugText())
							toast('Debug info copied')
						}}
					/>
				</Design.TableRowGroup>
			</Page>
		</ScrollView>
	)
}
