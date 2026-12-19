import type { VideoCodecName } from '../../shared/quality';

export type { VideoCodecName };

/** Puts the preferred codec first and keeps every other codec as a fallback. */
export function orderCodecs<T extends { mimeType: string }>(
  codecs: readonly T[],
  preferred: VideoCodecName,
): T[] {
  const mime = `video/${preferred}`.toLowerCase();
  return [
    ...codecs.filter((codec) => codec.mimeType.toLowerCase() === mime),
    ...codecs.filter((codec) => codec.mimeType.toLowerCase() !== mime),
  ];
}

/**
 * The first negotiated codec of that format, to switch a running sender with
 * `RTCRtpEncodingParameters.codec` without renegotiating. Undefined when the
 * viewer did not accept the format or the browser does not list codecs.
 */
export function negotiatedCodec<T extends { mimeType: string }>(
  codecs: readonly T[] | undefined,
  preferred: VideoCodecName,
): T | undefined {
  const mime = `video/${preferred}`.toLowerCase();
  return codecs?.find((codec) => codec.mimeType.toLowerCase() === mime);
}
