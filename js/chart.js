/**
 * 金杯萃取控制图 (Brew Control Chart) SVG 渲染器
 * 横轴：萃取率 EY (%) [14% - 26%]
 * 纵轴：浓度 TDS (%) [手冲/浸泡 0.80% - 1.85% | 意式浓缩 6.0% - 14.0%]
 * 斜线：等比例线 (TDS = EY / Ratio)
 */

import { getModeConfig } from "./formulas.js";

export function renderGoldenCupChart(container, { mode = "filter", eyPct = 0, tdsPct = 0, valid = false, historyPoints = [] }) {
  if (!container) return;

  const cfg = getModeConfig(mode);
  const [eyMinAxis, eyMaxAxis] = cfg.chartEyRange;
  const [tdsMinAxis, tdsMaxAxis] = cfg.chartTdsRange;

  const W = 340;
  const H = 228;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const mapX = (ey) => padL + ((ey - eyMinAxis) / (eyMaxAxis - eyMinAxis)) * plotW;
  const mapY = (tds) => padT + plotH - ((tds - tdsMinAxis) / (tdsMaxAxis - tdsMinAxis)) * plotH;

  // 金杯目标矩形
  const gx1 = mapX(cfg.eyMin);
  const gx2 = mapX(cfg.eyMax);
  const gy1 = mapY(cfg.tdsMax);
  const gy2 = mapY(cfg.tdsMin);

  // X 轴网格刻度
  const xTicks = [14, 16, 18, 20, 22, 24, 26];
  const yTicks = mode === "espresso"
    ? [6, 8, 10, 12, 14]
    : [0.8, 1.0, 1.15, 1.30, 1.45, 1.65, 1.85];

  const gridLines = [];

  for (const xt of xTicks) {
    const x = mapX(xt);
    const isGoldenEdge = xt === 18 || xt === 22;
    gridLines.push(`
      <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}"
        stroke="currentColor" stroke-opacity="${isGoldenEdge ? 0.34 : 0.13}"
        stroke-dasharray="${isGoldenEdge ? "3,3" : "none"}" stroke-width="1" />
      <text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.72">${xt}%</text>
    `);
  }

  for (const yt of yTicks) {
    const y = mapY(yt);
    const isGoldenEdge = Math.abs(yt - cfg.tdsMin) < 0.01 || Math.abs(yt - cfg.tdsMax) < 0.01;
    const label = mode === "espresso" ? `${yt.toFixed(0)}%` : `${yt.toFixed(2)}%`;
    gridLines.push(`
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}"
        stroke="currentColor" stroke-opacity="${isGoldenEdge ? 0.34 : 0.13}"
        stroke-dasharray="${isGoldenEdge ? "3,3" : "none"}" stroke-width="1" />
      <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="currentColor" opacity="0.72">${label}</text>
    `);
  }

  // 等粉液比/粉水比斜线: TDS = EY / Ratio
  const ratioRays = [];
  for (const r of cfg.ratioLines) {
    // 计算射线在绘图区内的截断端点
    const pts = [];
    // 与左右边界交点
    for (const eyBound of [eyMinAxis, eyMaxAxis]) {
      const tdsAtEy = eyBound / r;
      if (tdsAtEy >= tdsMinAxis && tdsAtEy <= tdsMaxAxis) {
        pts.push({ ey: eyBound, tds: tdsAtEy });
      }
    }
    // 与上下边界交点
    for (const tdsBound of [tdsMinAxis, tdsMaxAxis]) {
      const eyAtTds = tdsBound * r;
      if (eyAtTds > eyMinAxis && eyAtTds < eyMaxAxis) {
        pts.push({ ey: eyAtTds, tds: tdsBound });
      }
    }
    if (pts.length >= 2) {
      pts.sort((a, b) => a.ey - b.ey);
      const p1 = pts[0];
      const p2 = pts[pts.length - 1];
      const x1 = mapX(p1.ey);
      const y1 = mapY(p1.tds);
      const x2 = mapX(p2.ey);
      const y2 = mapY(p2.tds);
      const lx = x2 - 4;
      const ly = Math.max(padT + 10, y2 + 10);
      ratioRays.push(`
        <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
          stroke="var(--accent-gold)" stroke-opacity="0.24" stroke-width="1" stroke-dasharray="4,3" />
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--accent-gold)" opacity="0.72">1:${r}</text>
      `);
    }
  }

  // 历史同模式幽灵点（最多最近 8 条，过滤非法/非有限数值）
  const safeHistory = Array.isArray(historyPoints)
    ? historyPoints.filter((pt) => {
        const ey = Number(pt?.eyPct);
        const tds = Number(pt?.tdsPct);
        return Number.isFinite(ey) && Number.isFinite(tds) && ey > 0 && tds > 0;
      })
    : [];
  const ghostDots = safeHistory.slice(0, 8).map((pt) => {
    const cx = mapX(Math.min(eyMaxAxis, Math.max(eyMinAxis, Number(pt.eyPct))));
    const cy = mapY(Math.min(tdsMaxAxis, Math.max(tdsMinAxis, Number(pt.tdsPct))));
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.5" fill="currentColor" opacity="0.32" />`;
  }).join("");

  // 当前冲煮落点
  let activeMarker = "";
  const safeEy = Number(eyPct);
  const safeTds = Number(tdsPct);
  if (valid && Number.isFinite(safeEy) && Number.isFinite(safeTds) && safeEy > 0 && safeTds > 0) {
    const clampedEy = Math.min(eyMaxAxis, Math.max(eyMinAxis, safeEy));
    const clampedTds = Math.min(tdsMaxAxis, Math.max(tdsMinAxis, safeTds));
    const cx = mapX(clampedEy);
    const cy = mapY(clampedTds);
    const inGolden = safeEy >= cfg.eyMin && safeEy <= cfg.eyMax && safeTds >= cfg.tdsMin && safeTds <= cfg.tdsMax;
    const dotColor = inGolden ? "var(--accent-green)" : "var(--accent-gold)";

    activeMarker = `
      <line x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${padT + plotH}"
        stroke="${dotColor}" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="2,2" />
      <line x1="${padL}" y1="${cy.toFixed(1)}" x2="${padL + plotW}" y2="${cy.toFixed(1)}"
        stroke="${dotColor}" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="2,2" />
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="${dotColor}" opacity="0.22" />
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${dotColor}" stroke="#FFFFFF" stroke-width="1.8" />
    `;
  }

  const svg = `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="金杯萃取控制图">
      <defs>
        <clipPath id="plot-clip">
          <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" />
        </clipPath>
      </defs>

      <!-- 绘图底板 -->
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" fill="currentColor" fill-opacity="0.03" />

      <!-- 网格与刻度 -->
      ${gridLines.join("")}

      <!-- 等比例斜线 -->
      <g clip-path="url(#plot-clip)">
        ${ratioRays.join("")}
      </g>

      <!-- 18%-22% 理想金杯甜区 -->
      <rect x="${gx1.toFixed(1)}" y="${gy1.toFixed(1)}"
        width="${Math.max(0, gx2 - gx1).toFixed(1)}"
        height="${Math.max(0, gy2 - gy1).toFixed(1)}"
        rx="4"
        fill="var(--accent-green)" fill-opacity="0.20"
        stroke="var(--accent-green)" stroke-opacity="0.75" stroke-width="1.4" />

      <!-- 语义分区微标 -->
      <text x="${((gx1 + gx2) / 2).toFixed(1)}" y="${(gy1 + 12).toFixed(1)}"
        text-anchor="middle" font-size="8.5" font-weight="700" fill="var(--accent-green)" opacity="0.95">理想金杯区</text>
      <text x="${(padL + 6)}" y="${(padT + 12)}" font-size="8" fill="currentColor" opacity="0.52">浓·萃取不足</text>
      <text x="${(padL + plotW - 6)}" y="${(padT + 12)}" text-anchor="end" font-size="8" fill="currentColor" opacity="0.52">浓·过萃</text>
      <text x="${(padL + 6)}" y="${(padT + plotH - 6)}" font-size="8" fill="currentColor" opacity="0.52">淡·萃取不足</text>
      <text x="${(padL + plotW - 6)}" y="${(padT + plotH - 6)}" text-anchor="end" font-size="8" fill="currentColor" opacity="0.52">淡·过萃</text>

      <!-- 历史同模式点与当前落点 -->
      <g clip-path="url(#plot-clip)">
        ${ghostDots}
        ${activeMarker}
      </g>

      <!-- 轴标题 -->
      <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 1}" text-anchor="middle" font-size="9" font-weight="600" fill="currentColor" opacity="0.55">
        萃取率 Extraction Yield (%)
      </text>
    </svg>
  `;

  container.innerHTML = svg;
}
