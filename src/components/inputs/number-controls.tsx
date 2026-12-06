import { useId } from 'react'
import { Label, Slider, SliderFill, SliderOutput, SliderThumb, SliderTrack } from 'react-aria-components'
import { minimumRecruitmentPeople, maximumWebRecruitmentPeople } from '../../modules/events/recruitment-size.js'
import { durationLabel, hourPresets, isRecruitmentHourPreset } from '../../modules/events/availability-duration.js'
type ParticipantRangeProps = {
  readonly minimum: number
  readonly capacity: number
  readonly disabled: boolean
  readonly error?: string
  readonly onChange: (minimum: number, capacity: number) => void
}

export function ParticipantRange({ minimum, capacity, disabled, error, onChange }: ParticipantRangeProps) {
  const noteId = useId()
  const errorId = useId()
  return <Slider className="party-size" data-equal={minimum === capacity || undefined} aria-describedby={error ? `${noteId} ${errorId}` : noteId}
    minValue={minimumRecruitmentPeople} maxValue={maximumWebRecruitmentPeople} step={1} isDisabled={disabled}
    value={[minimum, capacity]} onChange={([low, high]) => onChange(low!, high!)}>
    <div className="party-size__header">
      <Label className="party-choice-title">희망 인원</Label>
      <SliderOutput className="party-size__value">{minimum === capacity ? `${capacity}명` : `${minimum}~${capacity}명`}</SliderOutput>
    </div>
    <p className="field-help" id={noteId}>방장을 포함한 최소·최대 인원입니다.</p>
    <div className="party-size__control">
      <SliderTrack className="party-size__track">
        <div className="party-size__rail"><SliderFill className="party-size__fill" /></div>
        <SliderThumb className="party-size__thumb" index={0} name="minimum" aria-label="희망 최소 인원" />
        <SliderThumb className="party-size__thumb" index={1} name="capacity" aria-label="최대 인원" />
      </SliderTrack>
      <div aria-hidden="true" className="party-size__ends"><span>{minimumRecruitmentPeople}명</span><span>{maximumWebRecruitmentPeople}명</span></div>
    </div>
    {error && <span className="field-error" id={errorId}>{error}</span>}
  </Slider>
}

export function DurationPicker({ disabled, error, value, onChange, originalHours }: {
  readonly disabled: boolean
  readonly error?: string
  readonly originalHours?: number
  readonly value: number
  readonly onChange: (hours: number) => void
}) {
  const errorId = useId()
  const options = originalHours !== undefined && !isRecruitmentHourPreset(originalHours)
    ? [...hourPresets, { value: originalHours, label: durationLabel(originalHours * 60) }]
    : hourPresets
  return <fieldset className="duration-picker" disabled={disabled} aria-describedby={error ? errorId : undefined}>
    <legend>필요한 플레이 시간</legend>
    <div className="duration-chips">
      {options.map(preset => <label className="duration-chip" key={preset.value}>
        <input type="radio" name="durationHours" value={preset.value} checked={value === preset.value} onChange={() => onChange(preset.value)} />
        <span>{preset.label}</span>
      </label>)}
    </div>
    {error && <p className="field-error" id={errorId}>{error}</p>}
  </fieldset>
}
