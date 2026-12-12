import type { AimStats } from '../features/aim-trainer/aim-game';

export interface AimTrainerViewProps {
  stats: AimStats;
  best: number;
  newBest: boolean;
}

/**
 * Classes of the elements the trainer creates around this view. The layer is
 * transparent, so the app and the stream stay visible; a soft purple glow on
 * the edges shows the trainer is on.
 */
export const AIM_TRAINER_CLASSES = {
  layer:
    'fixed inset-0 z-[1990] cursor-crosshair overflow-hidden text-text outline-none select-none shadow-[inset_0_0_56px_rgb(184_160_255/38%),inset_0_0_0_1px_rgb(184_160_255/45%)] in-[.frameless-window]:top-8',
  canvas: 'absolute inset-0 size-full',
  view: 'pointer-events-none absolute inset-0 cursor-default',
};

const PILL =
  'rounded-[14px] border border-[rgb(184_160_255/28%)] bg-[rgb(18_18_24/82%)] shadow-[0_10px_30px_rgb(0_0_0/40%)] backdrop-blur-md';
const KBD =
  'rounded-[6px] border border-control-line bg-panel px-[7px] py-0.5 [font-family:inherit] text-[11px] text-kbd';

/** Compact buttons for the top bar, smaller than the shared `.button`. */
const BAR_BUTTON =
  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-[8px] border border-control-line bg-control px-2.5 text-[12px] font-semibold text-text hover:border-control-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple';

const PANEL_BUTTON =
  'inline-flex h-8 cursor-pointer items-center rounded-[10px] border px-3.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple';
const PANEL_PRIMARY = `${PANEL_BUTTON} border-purple bg-purple text-on-purple hover:brightness-110`;
const PANEL_SECONDARY = `${PANEL_BUTTON} border-control-line bg-control text-text hover:border-control-hover`;
const PANEL_SUBTLE = `${PANEL_BUTTON} border-transparent bg-transparent text-muted hover:text-text`;

const seconds = (ms: number) => Math.ceil(ms / 1000);

function Stat(props: { label: string; value: string }) {
  return (
    <div className="flex min-w-[84px] flex-col gap-0.5 rounded-[10px] bg-[rgb(255_255_255/5%)] px-3 py-2">
      <span className="text-[12px] text-kbd">{props.label}</span>
      <strong className="text-[18px] leading-6 tabular-nums">
        {props.value}
      </strong>
    </div>
  );
}

function Hints(props: { start: string }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-kbd">
      <span>
        <kbd className={KBD}>Espaço</kbd> ou clique: {props.start}
      </span>
      <span>
        <kbd className={KBD}>R</kbd> reinicia
      </span>
      <span>
        <kbd className={KBD}>Esc</kbd> pausa
      </span>
    </p>
  );
}

function CenterPanel({ stats, best, newBest }: AimTrainerViewProps) {
  if (stats.phase === 'running') return null;
  const finished = stats.phase === 'finished';
  const paused = stats.phase === 'paused';
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
      <section
        className={`${PILL} pointer-events-auto flex w-full max-w-[400px] flex-col gap-3 p-5`}
        aria-labelledby="aim-title"
      >
        <h2 id="aim-title" className="m-0 text-[20px] font-bold">
          {paused
            ? 'Pausado'
            : finished
              ? newBest
                ? 'Novo recorde!'
                : 'Fim da rodada'
              : 'Treino de mira'}
        </h2>
        {stats.phase === 'idle' && (
          <p className="m-0 text-[14px] leading-[21px] text-muted">
            Acerte os alvos antes que sumam. Acertos seguidos aumentam o combo e
            valem mais pontos. Os cliques no Discorja ficam bloqueados até você
            desligar o treino.
          </p>
        )}
        {finished && (
          <div className="flex flex-wrap gap-2">
            <Stat label="Pontos" value={String(stats.score)} />
            <Stat label="Precisão" value={`${stats.accuracy}%`} />
            <Stat label="Maior combo" value={`${stats.bestCombo}×`} />
            <Stat
              label="Reação"
              value={
                stats.averageReactionMs ? `${stats.averageReactionMs} ms` : '–'
              }
            />
          </div>
        )}
        <p className="m-0 text-[13px] text-kbd" role="status">
          Recorde: {best} pontos
        </p>
        <Hints
          start={paused ? 'continua' : finished ? 'joga de novo' : 'começa'}
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={PANEL_PRIMARY}
            data-aim={paused ? 'resume' : 'start'}
          >
            {paused ? 'Continuar' : finished ? 'Jogar de novo' : 'Começar'}
          </button>
          {paused && (
            <button type="button" className={PANEL_SECONDARY} data-aim="start">
              Reiniciar
            </button>
          )}
          <button type="button" className={PANEL_SUBTLE} data-aim="close">
            Desligar treino
          </button>
        </div>
      </section>
    </div>
  );
}

/** Small bar at the top and panels; targets and effects are on a canvas. */
export function AimTrainerView(props: AimTrainerViewProps) {
  const { stats } = props;
  return (
    <>
      <header
        className={`${PILL} pointer-events-auto absolute top-3 left-1/2 flex h-10 -translate-x-1/2 items-center gap-3.5 pr-1.5 pl-3.5 whitespace-nowrap`}
      >
        <strong className="text-[13px] text-purple">Treino de mira</strong>
        <span className="text-[13px] text-muted tabular-nums">
          <strong className="text-[16px] text-text">{stats.score}</strong> pts
        </span>
        <span
          className={`text-[13px] tabular-nums ${stats.combo >= 2 ? 'text-mint' : 'text-muted'}`}
        >
          Combo <strong className="text-[16px]">{stats.combo}×</strong>
        </span>
        <span className="text-[13px] text-muted tabular-nums">
          <strong className="text-[16px] text-text">
            {seconds(stats.remainingMs)}
          </strong>{' '}
          s
        </span>
        <div className="flex items-center gap-1.5">
          {stats.phase === 'running' && (
            <button type="button" className={BAR_BUTTON} data-aim="pause">
              Pausar{' '}
              <span className="text-[11px] font-normal text-kbd">Esc</span>
            </button>
          )}
          <button type="button" className={BAR_BUTTON} data-aim="close">
            Desligar
          </button>
        </div>
      </header>
      <CenterPanel {...props} />
    </>
  );
}
