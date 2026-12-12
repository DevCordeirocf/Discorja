import {
  acceleratorKeys,
  acceleratorSpoken,
  HOTKEY_ACTIONS,
  hotkeyWarning,
  HOTKEY_LABELS,
  type HotkeyAction,
} from '../../shared/hotkeys';
import type { HotkeySettingsView } from '../features/hotkeys';
import {
  GROUP_WARNING,
  GroupTitle,
  ROW_NOTE,
  ROW_TITLE,
  SettingsGroup,
  SettingsRow,
  SettingsSection,
  Switch,
} from './settings-parts';

const KBD =
  'rounded-[6px] border border-control-line bg-panel px-[7px] py-0.5 [font-family:inherit] text-[12px] text-text';

function Keys(props: { accelerator: string }) {
  const keys = acceleratorKeys(props.accelerator);
  if (!keys.length) return <span className="text-[13px] text-kbd">Nenhum</span>;
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {keys.map((key, index) => (
        <span key={`${index}-${key}`} className="flex items-center gap-1">
          {index > 0 && <span className="text-[12px] text-faint">+</span>}
          <kbd className={KBD}>{key}</kbd>
        </span>
      ))}
    </span>
  );
}

function HotkeyRow(props: { view: HotkeySettingsView; action: HotkeyAction }) {
  const { view, action } = props;
  const label = HOTKEY_LABELS[action];
  const accelerator = view.settings.bindings[action];
  const recording = view.recording === action;
  const status = view.status[action];
  const spoken = accelerator ? acceleratorSpoken(accelerator) : 'sem atalho';
  const warning = hotkeyWarning(accelerator);
  const disabled = !view.available || view.saving;
  // Keys and two buttons are wider than other controls, so they wrap below
  // the text instead of squeezing it in narrow windows.
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 short:py-[11px] [&+&]:border-t [&+&]:border-[#262731]">
      <div className="flex min-w-[220px] flex-[1_1_260px] flex-col gap-[3px]">
        <span className={ROW_TITLE} id={`hotkey-${action}-title`}>
          {label.title}
        </span>
        <small className={ROW_NOTE}>{label.note}</small>
        {warning && (
          <small className="text-[12px] leading-[17px] text-[#f0d28a]">
            {warning}
          </small>
        )}
        {view.settings.enabled && status === 'unavailable' && (
          <small className="text-[12px] leading-[17px] text-[#f0a8b8]">
            Outro programa já usa esta combinação.
          </small>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <span className="text-[13px] text-[#d2c4ff]" aria-hidden="true">
            Pressione a tecla ou combinação…
          </span>
        ) : (
          <Keys accelerator={accelerator} />
        )}
        <button
          type="button"
          className={`button ${recording ? 'primary' : 'secondary'}`}
          data-action="record-hotkey"
          data-hotkey={action}
          aria-pressed={recording}
          aria-describedby={`hotkey-${action}-title`}
          aria-label={
            recording
              ? `Gravando atalho para ${label.title}. Pressione a tecla ou combinação, ou Esc para cancelar.`
              : `Alterar atalho de ${label.title}, atual: ${spoken}`
          }
          disabled={disabled}
        >
          {recording ? 'Cancelar' : 'Alterar'}
        </button>
        <button
          type="button"
          className="button subtle"
          data-action="clear-hotkey"
          data-hotkey={action}
          aria-label={`Remover atalho de ${label.title}`}
          disabled={disabled || !accelerator}
        >
          Remover
        </button>
      </div>
    </div>
  );
}

export function HotkeySettingsPanel(props: { view: HotkeySettingsView }) {
  const { view } = props;
  return (
    <SettingsSection
      id="settings-hotkeys-heading"
      title="Atalhos"
      description="Funciona mesmo com o Discorja minimizado ou atrás de um jogo."
    >
      <SettingsGroup>
        <SettingsRow
          copy={
            <>
              <label className={ROW_TITLE} htmlFor="hotkeys-enabled">
                Ativar atalho global
              </label>
              <small className={ROW_NOTE}>
                Enquanto ativo, o atalho deixa de chegar aos outros programas.
              </small>
            </>
          }
          control={
            <Switch
              id="hotkeys-enabled"
              checked={view.settings.enabled}
              disabled={!view.available || view.saving}
            />
          }
        />
      </SettingsGroup>
      <GroupTitle>Transmissão</GroupTitle>
      <SettingsGroup label="Atalho de transmissão">
        {HOTKEY_ACTIONS.map((action) => (
          <HotkeyRow key={action} view={view} action={action} />
        ))}
      </SettingsGroup>
      {!view.available && (
        <p className={GROUP_WARNING}>
          Atalhos globais estão disponíveis somente no aplicativo instalado.
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          className="button subtle"
          data-action="reset-hotkeys"
          disabled={!view.available || view.saving}
        >
          Restaurar padrão
        </button>
      </div>
    </SettingsSection>
  );
}
