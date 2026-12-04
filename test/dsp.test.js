import test from 'node:test';
import assert from 'node:assert/strict';

import {
    parseFRData,
    parsePreferenceBounds,
    matchLRPair,
    averageChannelCurves,
    applyTilt,
    applyCompensation,
    applySmoothing,
    computeNormalizationOffset,
    evaluateCurve,
    interpolateLogX
} from '../js/dsp.js';
import { GraphState } from '../js/state.js';
import {
    compilePEQBank,
    evaluatePEQAtFreq,
    applyPEQToPoints,
    exportEqualizerAPO,
    parseEqualizerAPO,
    exportWaveletGraphicEQ,
    computeAutoEQ,
    WAVELET_127_FREQS
} from '../js/peq.js';
import {
    loadSavedLibrary,
    saveCurveToLibrary,
    removeCurveFromLibrary,
    isCurveSaved
} from '../js/storage.js';

test('parseFRData parses CSV/TXT with headers, comments, and unsorted rows', () => {
    const sample = `
* REW export
# comment
frequency,raw
1000, 80.5
20, 75.0
20000\t70.2
1000, 81.0
`;
    const pts = parseFRData(sample);
    assert.equal(pts.length, 3);
    assert.deepEqual(pts[0], { freq: 20, db: 75 });
    assert.deepEqual(pts[1], { freq: 1000, db: 81 });
    assert.deepEqual(pts[2], { freq: 20000, db: 70.2 });
});

test('parsePreferenceBounds parses 4-column CSV and orders upper/lower', () => {
    const sample = `
freq,db,upper_db,lower_db
20, 4, 8, 0
1000, 0, -2, 2
20000, -5, -1, -9
`;
    const pts = parsePreferenceBounds(sample);
    assert.equal(pts.length, 3);
    assert.deepEqual(pts[0], { freq: 20, db: 4, upper: 8, lower: 0 });
    assert.deepEqual(pts[1], { freq: 1000, db: 0, upper: 2, lower: -2 });
    assert.deepEqual(pts[2], { freq: 20000, db: -5, upper: -1, lower: -9 });
});

test('matchLRPair detects L/R naming variants without false positives', () => {
    assert.deepEqual(matchLRPair('HD600 L.txt', 'HD600 R.txt'), { baseName: 'HD600', leftIsFirst: true });
    assert.deepEqual(matchLRPair('IEM_R.csv', 'IEM_L.csv'), { baseName: 'IEM', leftIsFirst: false });
    assert.deepEqual(matchLRPair('Audeze (L).txt', 'Audeze (R).txt'), { baseName: 'Audeze', leftIsFirst: true });
    assert.deepEqual(matchLRPair('Model-L.csv', 'Model-R.csv'), { baseName: 'Model', leftIsFirst: true });
    assert.deepEqual(matchLRPair('HD600L.txt', 'HD600R.txt'), { baseName: 'HD600', leftIsFirst: true });

    assert.equal(matchLRPair('Neutral.txt', 'Monitor.txt'), null);
    assert.equal(matchLRPair('HD600 L.txt', 'HD650 R.txt'), null);
    assert.equal(matchLRPair('HD600 L.txt', 'HD600 L.txt'), null);
});

test('GraphState auto-groups L and R uploads into average and splits back into two', () => {
    const st = new GraphState();
    const leftPts = [{ freq: 20, db: 80 }, { freq: 1000, db: 82 }, { freq: 20000, db: 76 }];
    const rightPts = [{ freq: 20, db: 84 }, { freq: 1000, db: 86 }, { freq: 20000, db: 80 }];

    const r1 = st.addFrequencyResponse('HD600 L.txt', leftPts);
    assert.equal(r1.action, 'added');
    assert.equal(st.items.length, 1);

    const r2 = st.addFrequencyResponse('HD600 R.txt', rightPts);
    assert.equal(r2.action, 'grouped');
    assert.equal(st.items.length, 1);
    assert.equal(st.items[0].isGroup, true);
    assert.equal(st.items[0].name, 'HD600');

    const avg1k = interpolateLogX(st.items[0].points, 1000, 'db');
    assert.ok(Math.abs(avg1k - 84) < 1e-6);

    const split = st.splitLRGroup(st.items[0].id);
    assert.equal(split.length, 2);
    assert.equal(st.items.length, 2);
    assert.equal(st.items[0].isGroup, false);
    assert.equal(st.items[1].isGroup, false);
    assert.notEqual(st.items[0].color, st.items[1].color);

    // Re-group back into L+R
    const partner = st.findLRPartner(st.items[0].id);
    assert.ok(partner);
    const regrouped = st.combineLRPair(st.items[0].id, partner.partner.id);
    assert.equal(st.items.length, 1);
    assert.equal(regrouped.isGroup, true);
    assert.equal(regrouped.name, 'HD600');
    assert.ok(Math.abs(interpolateLogX(regrouped.points, 1000, 'db') - 84) < 1e-6);
});

test('applyTilt applies -1 dB/oct pivoted at 1 kHz accurately', () => {
    const pts = [
        { freq: 500, db: 0 },
        { freq: 1000, db: 0 },
        { freq: 2000, db: 0 }
    ];
    const tilted = applyTilt(pts, -1, 1000);
    assert.ok(Math.abs(tilted[0].db - 1) < 1e-9);
    assert.ok(Math.abs(tilted[1].db - 0) < 1e-9);
    assert.ok(Math.abs(tilted[2].db - (-1)) < 1e-9);
});

test('applyCompensation compensates preference bounds cleanly', () => {
    const pref = [
        { freq: 100, db: 10, upper: 14, lower: 6 },
        { freq: 1000, db: 5, upper: 8, lower: 2 },
        { freq: 10000, db: 15, upper: 20, lower: 10 }
    ];
    const target = [
        { freq: 100, db: 10 },
        { freq: 1000, db: 5 },
        { freq: 10000, db: 15 }
    ];
    const comp = applyCompensation(pref, target, ['db', 'upper', 'lower']);
    assert.deepEqual(comp[0], { freq: 100, db: 0, upper: 4, lower: -4 });
    assert.deepEqual(comp[1], { freq: 1000, db: 0, upper: 3, lower: -3 });
    assert.deepEqual(comp[2], { freq: 10000, db: 0, upper: 5, lower: -5 });
});

test('applySmoothing reduces ripple on oscillating curve', () => {
    const pts = [];
    for (let i = 0; i <= 240; i++) {
        const freq = 20 * Math.pow(2, (10 * i) / 240);
        const db = (i % 2 === 0 ? 4 : -4);
        pts.push({ freq, db });
    }
    const smoothed = applySmoothing(pts, 1 / 6);
    const midAmp = Math.abs(smoothed[120].db);
    assert.ok(midAmp < 0.5, `Expected smoothed amplitude < 0.5 dB, got ${midAmp}`);
});

test('computeNormalizationOffset aligns by specific frequency and by average', () => {
    const pts = [
        { freq: 100, db: 70 },
        { freq: 1000, db: 80 },
        { freq: 10000, db: 90 }
    ];
    const offFreq = computeNormalizationOffset(pts, 'freq', { freq: 1000, refDb: 0 });
    assert.ok(Math.abs(offFreq - (-80)) < 1e-9);

    const offAvg = computeNormalizationOffset(pts, 'average', { avgMinFreq: 100, avgMaxFreq: 10000, refDb: 0 });
    assert.ok(Math.abs(offAvg - (-80)) < 0.1);

    const offNone = computeNormalizationOffset(pts, 'none', {});
    assert.equal(offNone, 0);
});

test('evaluateCurve combines target tilt + compensation + per-curve offset', () => {
    const st = new GraphState();
    const target = st.addTarget('DF.csv', [
        { freq: 500, db: 0 },
        { freq: 1000, db: 0 },
        { freq: 2000, db: 0 }
    ]);
    target.tilt = -1; // Target is +1 at 500, 0 at 1k, -1 at 2k

    const fr = st.addFrequencyResponse('Test.csv', [
        { freq: 500, db: 1 },
        { freq: 1000, db: 0 },
        { freq: 2000, db: -1 }
    ]).item;
    fr.compensationId = target.id;
    fr.offsetDb = 2.5;

    const evaluated = evaluateCurve(fr, st.getItemsMap(), {
        ...st.settings,
        smoothing: 0,
        normMode: 'none'
    });

    assert.ok(Math.abs(evaluated[0].db - 2.5) < 1e-9);
    assert.ok(Math.abs(evaluated[1].db - 2.5) < 1e-9);
    assert.ok(Math.abs(evaluated[2].db - 2.5) < 1e-9);
});

test('PEQ biquad peaking filter hits exact gain at center frequency', () => {
    const bank = compilePEQBank([
        { enabled: true, type: 'PK', freq: 1000, gain: 6.0, q: 1.41 }
    ]);
    const at1k = evaluatePEQAtFreq(bank, 1000);
    const at20 = evaluatePEQAtFreq(bank, 20);
    assert.ok(Math.abs(at1k - 6.0) < 0.05, `Expected ~6 dB at 1kHz, got ${at1k}`);
    assert.ok(Math.abs(at20) < 0.2, `Expected ~0 dB at 20Hz, got ${at20}`);
});

test('Equalizer APO export and parse roundtrip', () => {
    const filters = [
        { enabled: true, type: 'LSQ', freq: 105, gain: 3.5, q: 0.71 },
        { enabled: true, type: 'PK', freq: 3000, gain: -2.0, q: 2.5 },
        { enabled: false, type: 'HSQ', freq: 8000, gain: 1.5, q: 0.71 }
    ];
    const apoText = exportEqualizerAPO(filters);
    assert.ok(apoText.startsWith('Preamp: -'));
    assert.ok(apoText.includes('Filter 1: ON LSQ Fc 105 Hz Gain 3.5 dB Q 0.71'));
    assert.ok(apoText.includes('Filter 3: OFF HSQ Fc 8000 Hz Gain 1.5 dB Q 0.71'));

    const parsed = parseEqualizerAPO(apoText);
    assert.equal(parsed.length, 3);
    assert.deepEqual(parsed[0], filters[0]);
    assert.deepEqual(parsed[1], filters[1]);
    assert.deepEqual(parsed[2], filters[2]);
});

test('Wavelet GraphicEQ export outputs 127 bands normalized to <= 0 dB', () => {
    const filters = [{ enabled: true, type: 'PK', freq: 1000, gain: 5.0, q: 1.0 }];
    const wavelet = exportWaveletGraphicEQ(filters, { normalizeZeroPeak: true });
    assert.ok(wavelet.startsWith('GraphicEQ: '));
    const pairs = wavelet.replace('GraphicEQ: ', '').split('; ');
    assert.equal(pairs.length, WAVELET_127_FREQS.length);
    for (const pair of pairs) {
        const [, gainStr] = pair.split(' ');
        assert.ok(Number(gainStr) <= 0.05, `Expected gain <= 0 dB, got ${gainStr}`);
    }
});

test('GraphState createPEQCurve creates a new entry that remembers and updates its PEQ', () => {
    const st = new GraphState();
    const pref = st.addPreferenceBound('Bounds.csv', [
        { freq: 100, db: 0, upper: 3, lower: -3 },
        { freq: 1000, db: 0, upper: 2, lower: -2 },
        { freq: 10000, db: 0, upper: 4, lower: -4 }
    ]);

    const filters = [{ enabled: true, type: 'PK', freq: 1000, gain: 4.0, q: 1.41 }];
    const peqItem = st.createPEQCurve(pref.id, filters);

    assert.equal(st.items.length, 2);
    assert.equal(peqItem.isPEQ, true);
    assert.equal(peqItem.kind, 'preference');
    assert.equal(peqItem.peqFilters.length, 1);
    assert.ok(Math.abs(peqItem.points[1].db - 4.0) < 0.05);
    assert.ok(Math.abs(peqItem.points[1].upper - 6.0) < 0.05);
    assert.ok(Math.abs(peqItem.points[1].lower - 2.0) < 0.05);

    // Update remembered PEQ live
    st.updatePEQFilters(peqItem.id, [{ enabled: true, type: 'PK', freq: 1000, gain: -3.0, q: 1.41 }]);
    assert.ok(Math.abs(peqItem.points[1].db - (-3.0)) < 0.05);
    assert.equal(peqItem.peqFilters[0].gain, -3.0);
});

test('computeAutoEQ fits multi-band deviation and ignores constant SPL offset', () => {
    const freqs = [];
    for (let i = 0; i <= 240; i++) {
        freqs.push(20 * Math.pow(1000, i / 240));
    }
    const target = freqs.map(freq => ({ freq, db: 0 }));
    // Synthetic headphone FR at +85 dB SPL with 3 biquad deviations
    const knownErr = [
        { enabled: true, type: 'LSQ', freq: 100, gain: -4.0, q: 0.71 },
        { enabled: true, type: 'PK', freq: 1500, gain: 5.5, q: 2.0 },
        { enabled: true, type: 'PK', freq: 6000, gain: -6.0, q: 3.0 }
    ];
    const source = applyPEQToPoints(
        freqs.map(freq => ({ freq, db: 85 })),
        knownErr
    );

    const res = computeAutoEQ(source, target, { maxBands: 5, minFreq: 20, maxFreq: 20000 });
    assert.ok(res.usedBands >= 1 && res.usedBands <= 5, `Expected 1..5 bands, got ${res.usedBands}`);
    assert.ok(res.rmseBefore > 1.5, `Expected significant initial RMSE, got ${res.rmseBefore}`);
    assert.ok(res.rmseAfter < 0.25, `Expected low fitted RMSE, got ${res.rmseAfter}`);

    for (let i = 1; i < res.filters.length; i++) {
        assert.ok(res.filters[i].freq >= res.filters[i - 1].freq, 'Filters should be sorted by frequency');
    }
});

test('computeAutoEQ respects minFreq, maxFreq, and maxBands limits', () => {
    const freqs = [];
    for (let i = 0; i <= 240; i++) {
        freqs.push(20 * Math.pow(1000, i / 240));
    }
    const target = freqs.map(freq => ({ freq, db: 0 }));
    // Peak inside [200, 4000] at 1000 Hz, plus huge peak outside at 12000 Hz
    const source = applyPEQToPoints(
        freqs.map(freq => ({ freq, db: 0 })),
        [
            { enabled: true, type: 'PK', freq: 1000, gain: 6.0, q: 2.0 },
            { enabled: true, type: 'PK', freq: 12000, gain: 10.0, q: 2.5 }
        ]
    );

    const res = computeAutoEQ(source, target, { maxBands: 2, minFreq: 200, maxFreq: 4000 });
    assert.ok(res.usedBands >= 1 && res.usedBands <= 2);
    assert.ok(res.rmseAfter < 0.2, `Expected tight in-band fit, got ${res.rmseAfter}`);
    for (const f of res.filters) {
        assert.ok(f.freq >= 200 && f.freq <= 4000, `Filter freq ${f.freq} outside [200, 4000]`);
        assert.equal(f.type, 'PK', 'Restricted midband range should not emit shelves bleeding out of band');
    }
});

test('storage library saves, deduplicates, loads, and removes targets, bounds, and FRs', () => {
    const store = new Map();
    const mockStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v))
    };

    const tgtRes = saveCurveToLibrary({
        kind: 'target',
        name: '5128 DF',
        filename: '5128 DF.csv',
        points: [{ freq: 20, db: 0 }, { freq: 1000, db: 2.5 }]
    }, mockStorage);
    assert.equal(tgtRes.ok, true);

    const prefRes = saveCurveToLibrary({
        kind: 'preference',
        name: 'Harman Bounds',
        filename: 'Harman Bounds.csv',
        points: [
            { freq: 20, db: 4, upper: 6, lower: 2 },
            { freq: 1000, db: 0, upper: 2, lower: -2 }
        ]
    }, mockStorage);
    assert.equal(prefRes.ok, true);

    const frRes = saveCurveToLibrary({
        kind: 'fr',
        name: 'HD600',
        filename: 'HD600.csv',
        points: [{ freq: 20, db: -4 }, { freq: 1000, db: 0 }]
    }, mockStorage);
    assert.equal(frRes.ok, true);

    // Re-saving same target updates in place without duplicating
    saveCurveToLibrary({
        kind: 'target',
        name: '5128 DF',
        filename: '5128 DF.csv',
        points: [{ freq: 20, db: 1 }, { freq: 1000, db: 3 }]
    }, mockStorage);

    const loaded = loadSavedLibrary(mockStorage);
    assert.equal(loaded.length, 3);
    assert.equal(isCurveSaved('fr', 'HD600', mockStorage), true);

    const loadedPref = loaded.find(e => e.kind === 'preference');
    assert.equal(loadedPref.points[0].upper, 6);
    assert.equal(loadedPref.points[0].lower, 2);

    const loadedTgt = loaded.find(e => e.kind === 'target');
    assert.equal(loadedTgt.points[1].db, 3);

    removeCurveFromLibrary(frRes.id, mockStorage);
    assert.equal(isCurveSaved('fr', 'HD600', mockStorage), false);
    assert.equal(loadSavedLibrary(mockStorage).length, 2);
});
