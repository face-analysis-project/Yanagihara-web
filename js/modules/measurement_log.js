// 研究記録用ログ
// 撮影1回（被験者 × 反復 × 項目）ごとに1レコードを localStorage に保存し、
// 解析用に CSV（long / wide / summary）で書き出す。
// 画像は容量が大きいため保存しない（結果画面の「画像を保存」から個別に書き出す）。
//
// 本測定は正常時のみ。擬似麻痺の条件分けは行わない（v2 で廃止）。

import { mean, sd, fmt } from './stats.js';

const RECORDS_KEY = 'yanagihara_log_records_v2';
const LEGACY_RECORDS_KEY = 'yanagihara_log_records_v1';
const META_KEY = 'yanagihara_log_meta_v2';
const LEGACY_META_KEY = 'yanagihara_log_meta_v1';
export const LOG_SCHEMA_VERSION = 2;

export const SEXES = [
    { value: 'female', ja: '女性', en: 'Female' },
    { value: 'male', ja: '男性', en: 'Male' },
    { value: 'other', ja: 'その他', en: 'Other' },
    { value: 'na', ja: '無回答', en: 'Not stated' }
];

function labelOf(list, value, lang = 'ja') {
    const hit = list.find(x => x.value === value);
    if (!hit) return value ?? '';
    return lang === 'en' ? hit.en : hit.ja;
}

export function sexLabel(value, lang = 'ja') { return labelOf(SEXES, value, lang); }

// --- 評価モジュールの extras → 解析用の数値指標に正規化 ---------------------
// key: CSV の列名（ASCII固定）/ label: 人が読む名前 / unit: 単位 / scored: 採点に使われた指標か
const METRIC_SPECS = {
    rest: [
        { key: 'eye_corner_diff_mm', label: '目尻の高さ左右差', unit: 'mm', get: e => e.eyeDiffMm, score: e => e.scoreEye, scored: true },
        { key: 'mouth_corner_diff_mm', label: '口角の高さ左右差', unit: 'mm', get: e => e.mouthDiffMm, score: e => e.scoreMouth, scored: true },
        { key: 'philtrum_tilt_deg', label: '人中の傾き', unit: 'deg', get: e => e.philtrumDeg, score: e => e.scorePhiltrum, scored: true }
    ],
    wrinkle: [
        { key: 'brow_move_r_mm', label: '右眉移動量', unit: 'mm', get: e => e.moveRmm, score: e => e.scoreR, scored: true },
        { key: 'brow_move_l_mm', label: '左眉移動量', unit: 'mm', get: e => e.moveLmm, score: e => e.scoreL, scored: true },
        { key: 'brow_symmetry_pct', label: '眉移動の対称性', unit: '%', get: e => e.ratioPercent, score: e => e.scoreRatio, scored: true }
    ],
    'blink-light': [
        { key: 'eye_closure_r_pct', label: '右目 閉じ度', unit: '%', get: e => e.right?.ratioR, score: e => e.right?.score, scored: true },
        { key: 'eye_gap_r_mm', label: '右目 閉眼時の隙間', unit: 'mm', get: e => e.right?.gapMm, score: () => null, scored: false },
        { key: 'lid_move_up_r_mm', label: '右目 上瞼移動量', unit: 'mm', get: e => e.right?.moveUpR, score: () => null, scored: false },
        { key: 'lid_move_low_r_mm', label: '右目 下瞼移動量', unit: 'mm', get: e => e.right?.moveLowR, score: () => null, scored: false },
        { key: 'eye_closure_l_pct', label: '左目 閉じ度', unit: '%', get: e => e.left?.ratioL, score: e => e.left?.score, scored: true },
        { key: 'eye_gap_l_mm', label: '左目 閉眼時の隙間', unit: 'mm', get: e => e.left?.gapMm, score: () => null, scored: false },
        { key: 'lid_move_up_l_mm', label: '左目 上瞼移動量', unit: 'mm', get: e => e.left?.moveUpL, score: () => null, scored: false },
        { key: 'lid_move_low_l_mm', label: '左目 下瞼移動量', unit: 'mm', get: e => e.left?.moveLowL, score: () => null, scored: false }
    ],
    wink: [
        { key: 'wink_closure_r_pct', label: '右目 閉じ度', unit: '%', get: e => e.right?.ratio, score: e => e.right?.score, scored: true },
        { key: 'wink_gap_r_mm', label: '右目 閉眼時の隙間', unit: 'mm', get: e => e.right?.gapMm, score: () => null, scored: false },
        { key: 'wink_closure_l_pct', label: '左目 閉じ度', unit: '%', get: e => e.left?.ratio, score: e => e.left?.score, scored: true },
        { key: 'wink_gap_l_mm', label: '左目 閉眼時の隙間', unit: 'mm', get: e => e.left?.gapMm, score: () => null, scored: false }
    ],
    nose: [
        { key: 'nose_move_r_mm', label: '右鼻翼の移動量', unit: 'mm', get: e => e.moveRmm, score: e => e.scoreR, scored: true },
        { key: 'nose_move_l_mm', label: '左鼻翼の移動量', unit: 'mm', get: e => e.moveLmm, score: e => e.scoreL, scored: true }
    ],
    cheek: [
        { key: 'cheek_puff_r_mm', label: '右頬の膨らみ', unit: 'mm', get: e => e.puffRmm, score: () => null, scored: false },
        { key: 'cheek_puff_r_pct', label: '右頬の膨張率', unit: '%', get: e => e.puffRPercent, score: e => e.scoreR, scored: true },
        { key: 'cheek_puff_l_mm', label: '左頬の膨らみ', unit: 'mm', get: e => e.puffLmm, score: () => null, scored: false },
        { key: 'cheek_puff_l_pct', label: '左頬の膨張率', unit: '%', get: e => e.puffLPercent, score: e => e.scoreL, scored: true },
        { key: 'cheek_ratio_pct', label: '頬膨張の左右比率', unit: '%', get: e => e.ratioPercent, score: e => e.scoreRatio, scored: true }
    ],
    whistle: [
        { key: 'mouth_width_rest_mm', label: '安静時の口幅', unit: 'mm', get: e => e.restWidthMm, score: () => null, scored: false },
        { key: 'mouth_width_act_mm', label: 'すぼめ時の口幅', unit: 'mm', get: e => e.actWidthMm, score: () => null, scored: false },
        { key: 'mouth_width_ratio_pct', label: '口幅比（すぼめ/安静）', unit: '%', get: e => e.ratioPercent, score: e => e.score, scored: true },
        { key: 'mouth_move_r_mm', label: '右口角の変化量', unit: 'mm', get: e => e.moveRmm, score: () => null, scored: false },
        { key: 'mouth_move_l_mm', label: '左口角の変化量', unit: 'mm', get: e => e.moveLmm, score: () => null, scored: false }
    ],
    eee: [
        { key: 'eee_move_r_mm', label: '右口角の移動量', unit: 'mm', get: e => e.dRmm, score: () => null, scored: false },
        { key: 'eee_move_l_mm', label: '左口角の移動量', unit: 'mm', get: e => e.dLmm, score: () => null, scored: false },
        { key: 'eee_symmetry_pct', label: '口角移動の対称性', unit: '%', get: e => e.ratio, score: e => e.score, scored: true }
    ],
    henoji: [
        { key: 'henoji_move_r_mm', label: '右口角の下降量', unit: 'mm', get: e => e.moveRmm, score: e => e.scoreR, scored: true },
        { key: 'henoji_move_l_mm', label: '左口角の下降量', unit: 'mm', get: e => e.moveLmm, score: e => e.scoreL, scored: true }
    ]
};
// 強い閉眼は軽い閉眼と同じ評価クラスを使うため、指標定義も共有する
METRIC_SPECS['blink-heavy'] = METRIC_SPECS['blink-light'];

function numOrNull(v) {
    // Number(null) と Number('') は 0 になるため、先に「値なし」を弾く。
    // ここを通さないと、採点対象外の指標や計測できなかった処理時間が 0 として記録されてしまう。
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

// 評価結果の extras を、CSV に落とせる指標の配列に変換する
export function buildMetrics(modeId, extras) {
    const specs = METRIC_SPECS[modeId];
    if (!specs || !extras) return [];
    return specs.map(spec => ({
        key: spec.key,
        label: spec.label,
        unit: spec.unit,
        value: numOrNull(spec.get(extras)),
        score: numOrNull(spec.score(extras)),
        scored: spec.scored
    })).filter(m => m.value !== null);
}

// --- CSV ユーティリティ -----------------------------------------------------
function csvCell(value) {
    if (value === null || value === undefined) return '';
    const s = String(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows) {
    // Excel が UTF-8 と判別できるよう BOM を付ける
    return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Safari 対策で解放を少し遅らせる
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pad(n) { return String(n).padStart(2, '0'); }

export function localDateString(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function localStampString(d = new Date()) {
    return `${localDateString(d)}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// --- 本体 -------------------------------------------------------------------
export class MeasurementLog {
    /**
     * @param {{id:string,name:string}[]} items 柳原法10項目（表示順）
     */
    constructor(items) {
        this.items = items;
        this.sessionId = makeId('sess');
        this.records = this.#loadRecords();
        this.meta = this.#loadMeta();
        this.lastError = null;
    }

    // --- 永続化 ---
    #loadRecords() {
        try {
            const raw = localStorage.getItem(RECORDS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : [];
            }
            return this.#migrateLegacyRecords();
        } catch {
            return [];
        }
    }

    /**
     * v1（擬似麻痺あり）の記録を引き継ぐ。
     * 本測定は正常時のみになったため、擬似麻痺のレコードは取り込まない。
     * 元データは v1 のキーに残すので、必要なら手動で取り出せる。
     */
    #migrateLegacyRecords() {
        try {
            const raw = localStorage.getItem(LEGACY_RECORDS_KEY);
            if (!raw) return [];
            const old = JSON.parse(raw);
            if (!Array.isArray(old)) return [];
            return old
                .filter(r => r && (r.condition === undefined || r.condition === 'normal'))
                .map(({ condition, paralysisSide, ...rest }) => ({ ...rest, schemaVersion: LOG_SCHEMA_VERSION }));
        } catch {
            return [];
        }
    }

    #loadMeta() {
        const defaults = {
            enabled: true,
            subjectId: '',
            age: '',
            sex: 'na',
            consent: false,
            trial: 1
        };
        try {
            const raw = localStorage.getItem(META_KEY) ?? localStorage.getItem(LEGACY_META_KEY);
            if (!raw) return defaults;
            // 旧キーから拾った場合は廃止した項目を落とす
            const { condition, paralysisSide, ...saved } = JSON.parse(raw);
            return { ...defaults, ...saved };
        } catch {
            return defaults;
        }
    }

    #persistRecords() {
        try {
            localStorage.setItem(RECORDS_KEY, JSON.stringify(this.records));
            this.lastError = null;
            return true;
        } catch (err) {
            // 容量超過など。データを失わないよう記録は残したまま呼び出し側に知らせる
            this.lastError = err;
            return false;
        }
    }

    saveMeta(patch = {}) {
        this.meta = { ...this.meta, ...patch };
        try {
            localStorage.setItem(META_KEY, JSON.stringify(this.meta));
        } catch { /* 保存できなくても計測は続行する */ }
        return this.meta;
    }

    // --- 記録 ---
    get isReady() {
        return this.meta.enabled === true && String(this.meta.subjectId ?? '').trim() !== '';
    }

    itemName(itemId) {
        return this.items.find(i => i.id === itemId)?.name ?? itemId;
    }

    /**
     * 1回の撮影結果を記録する。同じ 被験者/反復/項目 の既存レコードは
     * 「再撮影で置き換えられた」とみなし superseded=true にして集計から外す。
     */
    add(entry) {
        if (!this.isReady) return null;
        const m = this.meta;
        const now = new Date();
        const record = {
            recordId: makeId('rec'),
            schemaVersion: LOG_SCHEMA_VERSION,
            sessionId: this.sessionId,
            runId: entry.runId ?? null,
            timestamp: now.toISOString(),
            captureDate: localDateString(now),
            subjectId: String(m.subjectId).trim(),
            age: m.age === '' || m.age === null ? null : Number(m.age),
            sex: m.sex,
            consent: m.consent === true,
            trial: Number(m.trial) || 1,
            itemId: entry.itemId,
            itemName: this.itemName(entry.itemId),
            itemScore: numOrNull(entry.itemScore),
            scoreSum: numOrNull(entry.scoreSum),
            scoreCount: numOrNull(entry.scoreCount),
            metrics: entry.metrics ?? [],
            elapsedTotalMs: numOrNull(entry.elapsedTotalMs),
            analysisMs: numOrNull(entry.analysisMs),
            mmPerPx: numOrNull(entry.mmPerPx),
            canvasW: numOrNull(entry.canvasW),
            canvasH: numOrNull(entry.canvasH),
            camera: entry.camera ?? null,
            captureMode: entry.captureMode ?? 'single',
            superseded: false
        };

        this.records
            .filter(r => !r.superseded && this.#sameSlot(r, record))
            .forEach(r => { r.superseded = true; r.supersededBy = record.recordId; });

        this.records.push(record);
        this.#persistRecords();
        return record;
    }

    #sameSlot(a, b) {
        return a.subjectId === b.subjectId
            && Number(a.trial) === Number(b.trial)
            && a.itemId === b.itemId;
    }

    activeRecords() {
        return this.records.filter(r => !r.superseded);
    }

    remove(recordId) {
        const before = this.records.length;
        this.records = this.records.filter(r => r.recordId !== recordId);
        if (this.records.length !== before) this.#persistRecords();
        return before - this.records.length;
    }

    clear() {
        this.records = [];
        this.#persistRecords();
    }

    /** 被験者 × 反復 でまとめた行（wide / 進捗表示の共通土台） */
    groupedRuns() {
        const map = new Map();
        for (const r of this.activeRecords()) {
            const key = `${r.subjectId} ${r.trial}`;
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    subjectId: r.subjectId,
                    trial: Number(r.trial),
                    age: r.age,
                    sex: r.sex,
                    consent: r.consent,
                    captureDate: r.captureDate,
                    byItem: new Map()
                });
            }
            const g = map.get(key);
            // 同一スロットでは最新のレコードを採用する
            const prev = g.byItem.get(r.itemId);
            if (!prev || prev.timestamp < r.timestamp) g.byItem.set(r.itemId, r);
            if (r.captureDate < g.captureDate) g.captureDate = r.captureDate;
        }

        return Array.from(map.values())
            .map(g => {
                const recs = this.items.map(i => g.byItem.get(i.id)).filter(Boolean);
                const scores = recs.map(r => r.itemScore).filter(v => Number.isFinite(v));
                return {
                    ...g,
                    records: recs,
                    itemsDone: recs.length,
                    complete: recs.length === this.items.length,
                    totalScore: scores.reduce((a, b) => a + b, 0),
                    elapsedMean: mean(recs.map(r => r.elapsedTotalMs)),
                    analysisMean: mean(recs.map(r => r.analysisMs))
                };
            })
            .sort((a, b) =>
                a.subjectId.localeCompare(b.subjectId)
                || a.trial - b.trial);
    }

    subjectIds() {
        return Array.from(new Set(this.activeRecords().map(r => r.subjectId))).sort();
    }

    stats() {
        const active = this.activeRecords();
        const runs = this.groupedRuns();
        return {
            totalRecords: this.records.length,
            activeRecords: active.length,
            supersededRecords: this.records.length - active.length,
            subjects: this.subjectIds().length,
            runs: runs.length,
            completeRuns: runs.filter(r => r.complete).length,
            elapsedMean: mean(active.map(r => r.elapsedTotalMs)),
            elapsedSd: sd(active.map(r => r.elapsedTotalMs)),
            analysisMean: mean(active.map(r => r.analysisMs)),
            analysisSd: sd(active.map(r => r.analysisMs))
        };
    }

    // --- 書き出し -----------------------------------------------------------

    /** long形式: 1指標=1行。解析ソフトにそのまま渡せる生データ。 */
    toLongCsv({ includeSuperseded = true } = {}) {
        const header = [
            'record_id', 'session_id', 'run_id', 'timestamp', 'capture_date',
            'subject_id', 'age', 'sex', 'sex_label', 'consent',
            'trial',
            'item_id', 'item_name', 'item_score', 'score_sum', 'score_count',
            'metric_key', 'metric_label', 'metric_value', 'metric_unit', 'metric_score', 'metric_scored',
            'elapsed_total_ms', 'analysis_ms', 'mm_per_px', 'canvas_w', 'canvas_h',
            'camera', 'capture_mode', 'superseded'
        ];
        const source = includeSuperseded ? this.records : this.activeRecords();
        const rows = [header];

        for (const r of source) {
            const base = [
                r.recordId, r.sessionId, r.runId ?? '', r.timestamp, r.captureDate,
                r.subjectId, r.age ?? '', r.sex, sexLabel(r.sex), r.consent ? 1 : 0,
                r.trial,
                r.itemId, r.itemName, r.itemScore ?? '', r.scoreSum ?? '', r.scoreCount ?? ''
            ];
            const tail = [
                fmt(r.elapsedTotalMs, 0), fmt(r.analysisMs, 0), fmt(r.mmPerPx, 6),
                r.canvasW ?? '', r.canvasH ?? '', r.camera ?? '', r.captureMode ?? '',
                r.superseded ? 1 : 0
            ];
            if (!r.metrics?.length) {
                rows.push([...base, '', '', '', '', '', '', ...tail]);
                continue;
            }
            for (const m of r.metrics) {
                rows.push([
                    ...base,
                    m.key, m.label, fmt(m.value, 3), m.unit,
                    m.score ?? '', m.scored ? 1 : 0,
                    ...tail
                ]);
            }
        }
        return toCsv(rows);
    }

    /** wide形式: 被験者×反復=1行。10項目のスコアと合計40点満点。 */
    toWideCsv() {
        const header = [
            'subject_id', 'age', 'sex', 'sex_label', 'consent', 'capture_date', 'trial',
            ...this.items.map(i => `${i.id}_score`),
            'total_score', 'max_score', 'items_recorded', 'complete',
            'elapsed_total_ms_mean', 'analysis_ms_mean'
        ];
        const rows = [header];

        for (const g of this.groupedRuns()) {
            rows.push([
                g.subjectId, g.age ?? '', g.sex, sexLabel(g.sex), g.consent ? 1 : 0, g.captureDate, g.trial,
                ...this.items.map(i => g.byItem.get(i.id)?.itemScore ?? ''),
                g.totalScore, this.items.length * 4, g.itemsDone, g.complete ? 1 : 0,
                fmt(g.elapsedMean, 0), fmt(g.analysisMean, 0)
            ]);
        }
        return toCsv(rows);
    }

    /**
     * summary形式: block 列で複数の集計を1ファイルにまとめる。
     *  - subject_total          : 被験者ごとの合計スコア（反復間のSD＝再現性）
     *  - overall_total          : 被験者間の合計スコア 平均±SD（被験者内は反復の平均を代表値にする）
     *  - item_score             : 項目ごとの被験者間 平均±SD
     *  - item_score_repeat_sd   : 項目ごとの反復間SD（被験者内SDを平均したもの）
     *  - metric_value           : 計測値（mm/deg/%）の被験者間 平均±SD ← 図5の作図用
     *  - metric_value_repeat_sd : 計測値の反復間SD
     *  - processing_time        : 撮影開始〜結果表示 / 解析のみ
     */
    toSummaryCsv() {
        const header = ['block', 'subject_id', 'item_id', 'item_name', 'metric_key', 'unit', 'n', 'mean', 'sd', 'min', 'max'];
        const rows = [header];

        const push = (block, subjectId, itemId, itemName, metricKey, unit, values, digits = 2) => {
            const xs = (values ?? []).filter(v => Number.isFinite(v));
            if (xs.length === 0) return;
            rows.push([
                block, subjectId, itemId, itemName, metricKey, unit,
                xs.length, fmt(mean(xs), digits), fmt(sd(xs), digits),
                fmt(Math.min(...xs), digits), fmt(Math.max(...xs), digits)
            ]);
        };

        // 被験者ごとに、反復撮影を束ねる
        const bySubject = new Map();
        for (const g of this.groupedRuns()) {
            if (!bySubject.has(g.subjectId)) {
                bySubject.set(g.subjectId, { totals: [], perItem: new Map(), perMetric: new Map() });
            }
            const b = bySubject.get(g.subjectId);
            if (g.complete) b.totals.push(g.totalScore);

            for (const item of this.items) {
                const rec = g.byItem.get(item.id);
                if (!rec) continue;

                if (Number.isFinite(rec.itemScore)) {
                    if (!b.perItem.has(item.id)) b.perItem.set(item.id, []);
                    b.perItem.get(item.id).push(rec.itemScore);
                }
                for (const mt of rec.metrics ?? []) {
                    if (!Number.isFinite(mt.value)) continue;
                    // 軽い閉眼と強い閉眼は同じ評価クラス＝同じ metric key を返すため、
                    // 項目IDと組にしないと2項目が1行に混ざってしまう。
                    const key = `${item.id}.${mt.key}`;
                    if (!b.perMetric.has(key)) {
                        b.perMetric.set(key, { itemId: item.id, itemName: item.name, metricKey: mt.key, unit: mt.unit, values: [] });
                    }
                    b.perMetric.get(key).values.push(mt.value);
                }
            }
        }

        // 1) 被験者ごとの合計スコア（反復間SD＝再現性）
        for (const [subjectId, b] of bySubject) {
            push('subject_total', subjectId, 'total', '合計スコア', '', 'point', b.totals);
        }

        // 2) 被験者間の合計スコア
        const subjectTotals = [...bySubject.values()].map(b => mean(b.totals)).filter(Number.isFinite);
        push('overall_total', '(all)', 'total', '合計スコア', '', 'point', subjectTotals);

        // 3-4) 項目スコア: 被験者間の分布と、反復間SD
        for (const item of this.items) {
            const subjectMeans = [];
            const repeatSds = [];
            for (const b of bySubject.values()) {
                const vals = b.perItem.get(item.id);
                if (!vals?.length) continue;
                subjectMeans.push(mean(vals));
                const s = sd(vals);
                if (s !== null) repeatSds.push(s);
            }
            push('item_score', '(all)', item.id, item.name, '', 'point', subjectMeans);
            push('item_score_repeat_sd', '(all)', item.id, item.name, '', 'point', repeatSds);
        }

        // 5-6) 計測値: 被験者間の分布（図5用）と、反復間SD
        const metricOrder = [];
        const metricInfo = new Map();
        for (const b of bySubject.values()) {
            for (const [key, info] of b.perMetric) {
                if (!metricInfo.has(key)) { metricInfo.set(key, info); metricOrder.push(key); }
            }
        }
        for (const key of metricOrder) {
            const info = metricInfo.get(key);
            const subjectMeans = [];
            const repeatSds = [];
            for (const b of bySubject.values()) {
                const vals = b.perMetric.get(key)?.values;
                if (!vals?.length) continue;
                subjectMeans.push(mean(vals));
                const s = sd(vals);
                if (s !== null) repeatSds.push(s);
            }
            push('metric_value', '(all)', info.itemId, info.itemName, info.metricKey, info.unit, subjectMeans, 3);
            push('metric_value_repeat_sd', '(all)', info.itemId, info.itemName, info.metricKey, info.unit, repeatSds, 3);
        }

        // 7) 処理時間
        const active = this.activeRecords();
        push('processing_time', '(all)', 'all', '撮影開始〜結果表示', 'elapsed_total_ms', 'ms', active.map(r => r.elapsedTotalMs), 0);
        push('processing_time', '(all)', 'all', '解析〜結果表示', 'analysis_ms', 'ms', active.map(r => r.analysisMs), 0);

        return toCsv(rows);
    }

    toJson() {
        return JSON.stringify({
            schemaVersion: LOG_SCHEMA_VERSION,
            exportedAt: new Date().toISOString(),
            items: this.items,
            records: this.records
        }, null, 2);
    }

    /** JSONバックアップを取り込む。recordId が既存と重複する分は読み飛ばす。 */
    importJson(text) {
        const parsed = JSON.parse(text);
        const incoming = Array.isArray(parsed) ? parsed : parsed?.records;
        if (!Array.isArray(incoming)) throw new Error('records が見つかりません');
        const known = new Set(this.records.map(r => r.recordId));
        const added = incoming.filter(r => r?.recordId && !known.has(r.recordId));
        this.records = this.records.concat(added);
        this.#persistRecords();
        return added.length;
    }

    filenameStem(kind) {
        const subjects = this.subjectIds();
        const who = subjects.length === 1 ? subjects[0] : `n${subjects.length}`;
        return `yanagihara_${kind}_${who}_${localStampString()}`;
    }
}
