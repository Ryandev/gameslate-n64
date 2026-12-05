/* Written from a format description (no reference implementation consulted); MIT. A synthetic mp3lz stream built by hudson-lz.encode.ts; its output was taken from the original routine, run as a black box on the dev machine (not committed), on 2026-12-05. */

/* Record: zero-window match, literals, overlapping match, a match wrapping the ring end, a 66-byte match, then two trailing bytes that are not part of the stream. */
export const mp3lzGoldenInput =
    '0000006e00000001f600024753c3c7303132330b3435fcd17acfffdead';

export const mp3lzGoldenOutput =
    '000000000047534753475347534753475330313233343500000000000000000000000000000000000000007a30313233' +
    '343500000000000000000000000000000000000000007a30313233343500000000000000000000000000000000000000' +
    '007a303132333435000000000000';
