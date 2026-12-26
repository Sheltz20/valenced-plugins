import Page from '@valenced/components/Page'
import { ToastActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { ScrollView } from 'react-native'
import { DefaultSettings, debug } from './shared'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from './shared'

type Props = ComponentProps<PluginSettingsComponent<{ jsonStorage: Settings }>>

function copyDebugInfo() {
	Clipboard.setString(JSON.stringify({ version: '0.2.1', ...debug }, null, 2))
	ToastActionCreators.open('SPAWN_BOOKINGS_COPIED', {
		text: 'Debug info copied',
	})
}

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: Props) {
	const { enabled, showFree, showPicture } = {
		...DefaultSettings,
		...storage.use(),
	}

	return (
		<ScrollView>
			<Page>
				<Design.TableRowGroup
					title="Display"
					description="Leave and reopen the channel to see changes."
				>
					<Design.TableSwitchRow
						label="Tidy up booking messages"
						value={enabled}
						onValueChange={(enabled: boolean) => storage.set({ enabled })}
					/>
					<Design.TableSwitchRow
						label="Show free slots"
						value={showFree}
						onValueChange={(showFree: boolean) => storage.set({ showFree })}
					/>
					<Design.TableSwitchRow
						label="Show monster picture"
						subLabel="Turn off to give the text the full width"
						value={showPicture}
						onValueChange={(showPicture: boolean) =>
							storage.set({ showPicture })
						}
					/>
				</Design.TableRowGroup>
				<Design.TableRowGroup title="Not working?">
					<Design.TableRow
						label="Copy debug info"
						subLabel={`Hook ${debug.hooked ? 'active' : 'NOT active'} · ${debug.drawn} drawn · ${debug.converted} converted${debug.lastMissed ? ' · unrecognised message saved' : ''}${debug.lastError ? ' · error' : ''}`}
						onPress={copyDebugInfo}
					/>
				</Design.TableRowGroup>
			</Page>
		</ScrollView>
	)
}
