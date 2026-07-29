// 研究用ログの集計に使う最小限の統計関数
// すべて「有限の数値だけ」を対象にし、該当が無い場合は null を返す。

function finiteOnly(values) {
    // Number(null) と Number('') は 0 になるため、変換前に「値なし」を落とす。
    // そうしないと未計測の項目が 0 として平均・SD に混ざる。
    return (values ?? [])
        .filter(v => v !== null && v !== undefined && v !== '')
        .map(Number)
        .filter(v => Number.isFinite(v));
}

export function count(values) {
    return finiteOnly(values).length;
}

export function mean(values) {
    const xs = finiteOnly(values);
    if (xs.length === 0) return null;
    return xs.reduce((a, b) => a + b, 0) / xs.length;
}

// 標本標準偏差（不偏分散 / n-1）。n<2 では算出不能なので null。
export function sd(values) {
    const xs = finiteOnly(values);
    if (xs.length < 2) return null;
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const variance = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
    return Math.sqrt(variance);
}

export function min(values) {
    const xs = finiteOnly(values);
    return xs.length ? Math.min(...xs) : null;
}

export function max(values) {
    const xs = finiteOnly(values);
    return xs.length ? Math.max(...xs) : null;
}

// CSV / 画面表示用の丸め。null は空文字にする。
export function fmt(value, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '';
    return Number(value).toFixed(digits);
}

// 「平均 ± SD」表記
export function meanSdLabel(values, digits = 2) {
    const m = mean(values);
    if (m === null) return '';
    const s = sd(values);
    return s === null ? fmt(m, digits) : `${fmt(m, digits)} ± ${fmt(s, digits)}`;
}
