import { Design } from '@valenced/discord/design'
import { dayLabel, shiftDuration, shiftStart, timeLabel, toClock, toDuration } from './booking'
import type { Choice, Preset } from './booking'

type Step = [text: string, onPress: () => void, disabled?: boolean]

export function Stepper({ label, steps }: { label: string; steps: Step[] }) {
	return (
		<Design.Stack spacing={8}>
			<Design.Text variant="text-md/semibold">{label}</Design.Text>
			<Design.Stack direction="horizontal" spacing={8}>
				{steps.map(([text, onPress, disabled]) => (
					<Design.Button
						key={text}
						grow
						size="sm"
						variant="secondary"
						text={text}
						disabled={disabled}
						onPress={onPress}
					/>
				))}
			</Design.Stack>
		</Design.Stack>
	)
}

/** Day, time and length */
export function ChoiceSteppers({
	choice,
	preset,
	setDay,
	change,
}: {
	choice: Choice
	preset?: Preset
	/** Leave out to only pick a time */
	setDay?(day: number): void
	change(change: Partial<Choice>): void
}) {
	const { day, start, duration } = choice
	return (
		<>
			{setDay && (
				<Stepper
					label={dayLabel(day)}
					steps={[
						['Earlier day', () => setDay(day - 1), day <= 0],
						['Later day', () => setDay(day + 1)],
					]}
				/>
			)}
			{start !== undefined && (
				<Stepper
					label={`Time: ${
						preset
							? timeLabel(preset, choice)
							: `${toClock(start)}–${toClock((start + (duration ?? 0)) % 1440)}`
					}`}
					steps={(
						[
							['−1h', -60],
							['−15m', -15],
							['+15m', 15],
							['+1h', 60],
						] as const
					).map(([text, by]): Step => [
						text,
						() => change({ start: shiftStart(start, by) }),
					])}
				/>
			)}
			{duration !== undefined && (
				<Stepper
					label={`Length: ${toDuration(duration)}`}
					steps={[
						['−15m', () => change({ duration: shiftDuration(duration, -15) })],
						['+15m', () => change({ duration: shiftDuration(duration, 15) })],
					]}
				/>
			)}
		</>
	)
}
