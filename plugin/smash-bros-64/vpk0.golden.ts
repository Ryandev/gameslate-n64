/* Written from a format description (no reference implementation consulted); MIT. A synthetic vpk0 stream built by vpk0.encode.ts; its output was taken from the original routine, run as a black box on the dev machine (not committed), on 2026-12-05. */

/* Mode 1 with two-level trees: plain unit counts, all three escape remainders, overlapping copies and literals. */
export const vpk0GoldenInput =
    '76706b3000000048010101013c0606c8242219108a4623922e4425a7326433c1e4f5a708';

export const vpk0GoldenOutput =
    '41424344454647484546474845464748484848484847484848484848474848484848484878797a484546474848484848' +
    '4847484848484848474848484848484878797a4845464748';
