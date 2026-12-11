import {
  SOUND_CATEGORIES,
  SOUND_CATEGORY_LABELS,
  type SoundPreferences,
} from '../features/sounds';
import { SyncedInput } from '../ui/components/synced-input';
import {
  GroupTitle,
  ROW_NOTE,
  ROW_TITLE,
  SettingsGroup,
  SettingsRow,
  SettingsSection,
  Switch,
} from './settings-parts';

export function SoundSettingsPanel(props: { preferences: SoundPreferences }) {
  const { preferences } = props;
  const off = !preferences.enabled;
  return (
    <SettingsSection
      id="settings-sounds-heading"
      title="Sons"
      description="Avisos curtos quando algo muda na sala, mesmo com o Discorja em segundo plano."
    >
      <SettingsGroup>
        <SettingsRow
          copy={
            <>
              <label className={ROW_TITLE} htmlFor="sound-enabled">
                Avisos sonoros
              </label>
              <small className={ROW_NOTE}>
                Tocados neste computador. Se você transmitir com o som do
                computador, quem assiste também ouve.
              </small>
            </>
          }
          control={
            <Switch
              id="sound-enabled"
              checked={preferences.enabled}
              disabled={false}
            />
          }
        />
        <SettingsRow
          copy={
            <>
              <label className={ROW_TITLE} htmlFor="sound-volume">
                Volume dos avisos
              </label>
              <small className={ROW_NOTE} id="sound-volume-note">
                Independe do volume de quem você assiste.
              </small>
            </>
          }
          control={
            <div className="flex items-center gap-3">
              <SyncedInput
                id="sound-volume"
                className="w-[160px] accent-purple disabled:opacity-60"
                type="range"
                min={0}
                max={100}
                step={5}
                value={String(preferences.volume)}
                aria-describedby="sound-volume-note"
                aria-valuetext={`${preferences.volume}%`}
                disabled={off}
              />
              <output
                htmlFor="sound-volume"
                className="w-10 text-right text-[13px] text-muted tabular-nums"
                id="sound-volume-value"
              >
                {preferences.volume}%
              </output>
              <button
                type="button"
                className="button secondary"
                data-action="test-sound"
                disabled={preferences.volume === 0}
              >
                Testar som
              </button>
            </div>
          }
        />
      </SettingsGroup>
      <GroupTitle>Tocar quando</GroupTitle>
      <SettingsGroup label="Avisos sonoros por tipo">
        {SOUND_CATEGORIES.map((category) => (
          <SettingsRow
            key={category}
            copy={
              <>
                <label
                  className={ROW_TITLE}
                  htmlFor={`sound-category-${category}`}
                >
                  {SOUND_CATEGORY_LABELS[category].title}
                </label>
                <small className={ROW_NOTE}>
                  {SOUND_CATEGORY_LABELS[category].note}
                </small>
              </>
            }
            control={
              <Switch
                id={`sound-category-${category}`}
                checked={preferences.categories[category]}
                disabled={off}
              />
            }
          />
        ))}
      </SettingsGroup>
    </SettingsSection>
  );
}
