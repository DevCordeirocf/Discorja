import type { SoundCue } from './sound-cues';

/** What the room looked like at one render, as far as sounds are concerned. */
export interface RoomSoundSnapshot {
  roomKey: string;
  /** False until the first participant list arrives after joining. */
  ready: boolean;
  /** Other people in the room. */
  others: string[];
  /** Other people transmitting right now. */
  liveOthers: string[];
  /** This person is transmitting. */
  sharing: boolean;
  /** People watching this person's transmission. */
  watchers: number;
}

const added = (before: string[], after: string[]) =>
  after.some((id) => !before.includes(id));
const removed = (before: string[], after: string[]) =>
  before.some((id) => !after.includes(id));

/**
 * Compares two snapshots and returns the cues to consider, most important
 * first. Joining a room plays one cue for the arrival, not one per member.
 */
export function roomSoundCues(
  previous: RoomSoundSnapshot | null,
  next: RoomSoundSnapshot | null,
): SoundCue[] {
  if (!previous && !next) return [];
  if (!next) return ['self-leave'];
  if (!previous || previous.roomKey !== next.roomKey) return ['self-join'];
  const cues: SoundCue[] = [];
  if (!previous.sharing && next.sharing) cues.push('share-start');
  if (previous.sharing && !next.sharing) cues.push('share-stop');
  // The first participant list is the room as found, not new arrivals.
  if (!previous.ready || !next.ready) return cues;
  if (added(previous.liveOthers, next.liveOthers)) cues.push('stream-start');
  if (removed(previous.liveOthers, next.liveOthers)) cues.push('stream-stop');
  if (added(previous.others, next.others)) cues.push('user-join');
  if (removed(previous.others, next.others)) cues.push('user-leave');
  if (previous.sharing && next.sharing && next.watchers > previous.watchers)
    cues.push('viewer-join');
  return cues;
}

/** Plays at most one cue per change: the first one the settings allow. */
export function createRoomSoundTracker(play: (cue: SoundCue) => boolean) {
  let previous: RoomSoundSnapshot | null = null;
  return {
    update(next: RoomSoundSnapshot | null): SoundCue | null {
      const cues = roomSoundCues(previous, next);
      previous = next;
      return cues.find((cue) => play(cue)) ?? null;
    },
  };
}
