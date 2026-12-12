import { BOARD_COLORS } from '../../shared/board';

export interface RoomBoardViewProps {
  status: 'connecting' | 'open';
  people: number;
  /** From 0 to 1. */
  ink: number;
  /** The ink ran out on the last stroke. */
  dry: boolean;
  color: number;
  canClear: boolean;
  confirmClear: boolean;
}

/** Same layer as "Treino de mira", with a mint glow to tell them apart. */
export const ROOM_BOARD_CLASSES = {
  layer:
    'fixed inset-0 z-[1990] cursor-crosshair overflow-hidden text-text outline-none select-none shadow-[inset_0_0_48px_rgb(166_223_200/14%),inset_0_0_0_1px_rgb(166_223_200/18%)] in-[.frameless-window]:top-8',
  canvas: 'absolute inset-0 size-full',
  view: 'pointer-events-none absolute inset-0 cursor-default',
};

/** Names for the colors, in the order of `BOARD_COLORS`. */
export const BOARD_COLOR_NAMES = [
  'Branco',
  'Preto',
  'Vermelho',
  'Laranja',
  'Amarelo',
  'Verde',
  'Azul-claro',
  'Azul',
  'Roxo',
  'Rosa',
  'Cinza-claro',
  'Cinza',
  'Verde-limão',
  'Turquesa',
  'Violeta',
  'Marrom',
];

const PILL =
  'rounded-[14px] border border-[rgb(166_223_200/28%)] bg-[rgb(18_18_24/82%)] shadow-[0_10px_30px_rgb(0_0_0/40%)] backdrop-blur-md';
const BAR_BUTTON =
  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-[8px] border border-control-line bg-control px-2.5 text-[12px] font-semibold text-text hover:border-control-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint';
const SWATCH =
  'relative grid size-7 flex-none cursor-pointer place-items-center rounded-[8px] border-2 p-0 shadow-[inset_0_0_0_1px_rgb(255_255_255/22%)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint';

function shortcut(index: number): string | undefined {
  if (index < 9) return String(index + 1);
  if (index === 9) return '0';
}

export function RoomBoardView(props: RoomBoardViewProps) {
  const people =
    props.people <= 1 ? 'Só você' : `${props.people} pessoas pintando`;
  return (
    <>
      <header
        className={`${PILL} pointer-events-auto absolute top-3 left-1/2 flex h-10 -translate-x-1/2 items-center gap-3.5 pr-1.5 pl-3.5 whitespace-nowrap`}
      >
        <strong className="text-[13px] text-mint">Quadro da sala</strong>
        <span className="text-[13px] text-muted" role="status">
          {props.status === 'connecting' ? 'Conectando…' : people}
        </span>
        <span className="flex items-center gap-2 text-[12px] text-muted">
          Tinta
          <span
            className={`h-1.5 w-20 overflow-hidden rounded-full ${props.dry ? 'bg-[rgb(255_143_143/35%)]' : 'bg-[rgb(255_255_255/10%)]'}`}
            role="meter"
            aria-label="Tinta"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.ink * 100)}
          >
            <span
              className={`block h-full rounded-full ${props.dry ? 'bg-[#ff8f8f]' : 'bg-mint'}`}
              style={{ width: `${Math.round(props.ink * 100)}%` }}
            />
          </span>
        </span>
        <div className="flex items-center gap-1.5">
          {props.canClear && (
            <button
              type="button"
              className={`${BAR_BUTTON} ${props.confirmClear ? 'border-[#ff8f8f] text-[#ffb3b3]' : ''}`}
              data-board="clear"
            >
              {props.confirmClear ? 'Limpar para todos?' : 'Limpar'}
            </button>
          )}
          <button type="button" className={BAR_BUTTON} data-board="close">
            Fechar <span className="text-[11px] font-normal text-kbd">Esc</span>
          </button>
        </div>
      </header>
      <div
        className={`${PILL} pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 p-1.5`}
        role="toolbar"
        aria-label="Cores"
      >
        {BOARD_COLORS.map((color, index) => {
          const value = index + 1;
          const key = shortcut(index);
          const selected = props.color === value;
          return (
            <button
              key={color}
              type="button"
              className={`${SWATCH} ${selected ? 'scale-110 border-white' : 'border-transparent hover:border-[rgb(255_255_255/40%)]'} motion-reduce:scale-100`}
              style={{ background: color }}
              data-board-color={value}
              aria-label={`${BOARD_COLOR_NAMES[index]}${key ? `, tecla ${key}` : ''}`}
              aria-pressed={selected}
              title={BOARD_COLOR_NAMES[index]}
            />
          );
        })}
        <button
          type="button"
          className={`${SWATCH} ml-1 bg-control text-[11px] font-bold text-muted ${props.color === 0 ? 'scale-110 border-white text-text' : 'border-control-line hover:border-control-hover'} motion-reduce:scale-100`}
          data-board-color={0}
          aria-label="Borracha, tecla E ou botão direito"
          aria-pressed={props.color === 0}
          title="Borracha (E ou botão direito)"
        >
          E
        </button>
      </div>
    </>
  );
}
