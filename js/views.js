import {
  CLASS_NAMES, GOODS, GOOD_NAMES, JOB_NAMES, LABOR_LAWS, LAND_LAWS, ORDER, RELIEF_LAWS, RULES, SEASONS,
} from './config.js';
import { coverageRate, householdIndicators, operatingIncome, policyChanges, reportIndicators, retailShortfalls } from './insights.js';
import { seasonOf, summarize } from './kingdom.js';

const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
export const number = (amount) => nf.format(amount);
const sign = (amount) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${number(Math.abs(amount))}`;
const coins = (amount) => `${number(amount)}닢`;
const units = (amount) => `${number(amount)}개`;
const households = (amount) => `${number(amount)}가구`;
const known = (amount, format = number) => amount == null ? '—' : format(amount);
const povertyCriterion = `보유 현금 ${coins(RULES.reliefBelowCash)} 미만`;
const percent = (ratio) => `${number(ratio * 100)}%`;
const precisePercent = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
function consumptionPercent(ratio) {
  const rounded = percent(ratio);
  if (ratio >= 1 || rounded !== '100%') return rounded;
  const precise = precisePercent.format(ratio * 100);
  return precise === '100' ? '&lt;100%' : `${precise}%`;
}
const houseCode = (id) => `제 ${String(id).padStart(3, '0')} 가구`;
export function seasonName(turn) {
  const { year, season } = seasonOf(turn);
  return `${year}년차 ${SEASONS[season]}`;
}

const heading = (title, copy) => `<header class="view-heading"><h1>${title}</h1><p>${copy}</p></header>`;
const section = (title, copy = '', action = '') => `<header class="panel-heading"><div><h2>${title}</h2>${copy ? `<p>${copy}</p>` : ''}</div>${action}</header>`;
const viewLink = (view, text) => `<button class="text-button" type="button" data-view="${view}">${text} <span aria-hidden="true">→</span></button>`;
const emptyReport = () => '<p class="empty">첫 계절을 마치면 이곳에 기록이 쌓입니다.</p>';

function delta(amount, suffix, beneficial = 1) {
  if (!amount) return '<span class="delta neutral">변동 없음</span>';
  return `<span class="delta ${amount * beneficial > 0 ? 'rising' : 'falling'}">${sign(amount)}${suffix}</span>`;
}

function metric(label, amount, unit, icon, detail) {
  return `<article class="metric"><div class="metric-label"><span>${label}</span><span class="metric-icon" aria-hidden="true">${icon}</span></div>
    <div class="metric-value">${number(amount)}<small>${unit}</small></div><div class="metric-detail">${detail}</div></article>`;
}

function overviewMarket(state, report) {
  return `<article class="panel">
    ${section('시장 동향', report ? `${seasonName(report.turn - 1)} 결산` : '개장 기준 가격', viewLink('market', '시장 보기'))}
    <div class="market-summary">${GOODS.map((good) => {
      const change = report ? delta(state.prices[good] - report.previousPrices[good], '닢', -1) : '<span class="delta neutral">기준가</span>';
      return `<div class="market-list-row"><span class="commodity-icon ${good}" aria-hidden="true">${good === 'food' ? '❧' : '◇'}</span>
        <div class="market-name"><strong>${GOOD_NAMES[good]}</strong><small>${report ? `거래 ${number(report.market[good].sold)}개` : '단위당 가격'}</small></div>
        <div class="market-number"><strong>${coins(state.prices[good])}</strong>${change}</div></div>`;
    }).join('')}</div></article>`;
}

function classBar(summary) {
  return `<div class="class-bar" role="img" aria-label="계층별 가구 비율">
    ${ORDER.map((type) => `<span class="class-${type}" style="flex: ${summary.groups[type].households}" title="${CLASS_NAMES[type]} ${percent(summary.groups[type].households / summary.households)}"></span>`).join('')}
  </div>`;
}

function overviewPeople(summary) {
  return `<article class="panel">${section('가구 구성', `총 ${number(summary.households)}가구`, viewLink('people', '가구 보기'))}
    ${classBar(summary)}
    <div class="class-legend">${ORDER.map((type) => `<div><span class="class-dot class-${type}"></span><span>${CLASS_NAMES[type]}</span><strong>${number(summary.groups[type].households)}<small>가구</small></strong></div>`).join('')}</div></article>`;
}

function overviewReport(report) {
  return `<article class="panel overview-report">${section('최근 계절 보고서', report ? seasonName(report.turn - 1) : '기록 대기 중', viewLink('reports', '보고서 보기'))}
    ${report ? `<div class="brief-report"><span>조세 <strong>+${coins(report.tax)}</strong></span><span>구휼 <strong>${coins(report.relief)}</strong></span><span>직업 이동 <strong>${number(report.moves.length)}가구</strong></span><span>토지 매매 <strong>${number(report.landSales.length)}건</strong></span></div>` : emptyReport()}</article>`;
}

export function overview(state) {
  const summary = summarize(state);
  const report = state.reports[0];
  return `${heading('왕국 개요', '계절마다 달라지는 왕국의 경제와 시민의 삶을 살펴보세요.')}
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-content"><div class="hero-date"><span></span>${seasonName(state.turn)}</div>
      <h2 id="hero-title">작은 왕국의 헌법</h2>
      <p>법을 정하고, 한 계절 뒤 왕국의 변화를 지켜보세요.</p></div>
    </section>
    <div class="metrics">
      ${metric('총 인구', summary.population, '명', '♙', `${number(summary.households)}가구 거주`)}
      ${metric('국고 잔액', state.treasury, '닢', '▣', report ? `전 계절 ${delta(report.treasuryChange, '닢')}` : '개국 예산')}
      ${metric('평균 만족도', summary.satisfaction, '점', '◉', report ? `전 계절 ${delta(report.satisfactionChange, '점')}` : '100점 기준')}
      ${metric('빈곤 가구', summary.poor, '가구', '◇', `${povertyCriterion}${report ? `<br>전 계절 ${delta(report.poorChange, '가구', -1)}` : ''}`)}
    </div>
    <div class="dashboard-pair">${overviewMarket(state, report)}${overviewPeople(summary)}</div>
    ${overviewReport(report)}`;
}

function recordGrid(entries) {
  return `<dl class="record-grid">${entries.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function chart(good, reports) {
  const first = reports.at(-1)?.previousPrices[good] ?? RULES.initialPrice[good];
  const values = [first, ...reports.slice().reverse().map((report) => report.market[good].price)];
  return `<div class="chart"><canvas width="480" height="100" role="img" aria-label="${GOOD_NAMES[good]} 가격 추이 ${values.map(number).join(', ')}닢" data-chart="${values.join(',')}" data-good="${good}"></canvas></div>`;
}

export function drawCharts(root) {
  for (const canvas of root.querySelectorAll('canvas[data-chart]')) {
    const ctx = canvas.getContext('2d');
    const values = canvas.dataset.chart.split(',').map(Number);
    const { width, height } = canvas;
    const lo = Math.max(0, Math.min(...values) - 2);
    const hi = Math.max(...values) + 2;
    const y = (value) => height - 12 - (value - lo) / (hi - lo) * (height - 24);
    const x = (index) => 8 + index / (values.length - 1) * (width - 16);
    ctx.strokeStyle = '#ded7c7';
    ctx.lineWidth = 1;
    for (const row of [17, 50, 83]) {
      ctx.beginPath();
      ctx.moveTo(0, row);
      ctx.lineTo(width, row);
      ctx.stroke();
    }
    ctx.beginPath();
    if (values.length === 1) {
      ctx.moveTo(8, y(values[0]));
      ctx.lineTo(width - 8, y(values[0]));
    } else {
      values.forEach((value, index) => ctx[index === 0 ? 'moveTo' : 'lineTo'](x(index), y(value)));
    }
    ctx.strokeStyle = canvas.dataset.good === 'food' ? '#597454' : '#a37b45';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

export function market(state) {
  const report = state.reports[0];
  const summary = summarize(state);
  const indicators = report ? reportIndicators(state, report) : null;
  return `${heading('시장과 경제', '상품 재고와 소비 충족률로 시장의 부족 상황을 살펴보세요.')}
    <article class="panel market-access">
      ${section('가구의 물자 사정', report ? `${seasonName(report.turn - 1)} 결산` : '첫 결산 전')}
      ${recordGrid([['현금 기준 빈곤 가구', households(summary.poor)],
        ['생활물자 부족 가구', known(indicators?.shortage.any, households)]])}
      <p class="body-copy">${povertyCriterion}은 계절 말 기준입니다. 식량이나 생활 물품을 필요량만큼 소비하지 못한 가구는 물자 부족 가구로 한 번만 셉니다.</p>
    </article>
    <div class="dashboard-pair">${GOODS.map((good) => {
      const item = report?.market[good];
      const retail = indicators?.retail?.[good];
      const shortfalls = retail ? retailShortfalls(retail, item.sold) : null;
      return `<article class="panel">
        ${section(GOOD_NAMES[good], report ? `${seasonName(report.turn - 1)} 결산` : '개장 기준 가격')}
        <div class="chart-price"><strong>${coins(state.prices[good])}</strong>${report ? delta(state.prices[good] - report.previousPrices[good], '닢', -1) : ''}</div>
        ${chart(good, state.reports.slice(0, 12))}
        <div class="market-balance">${recordGrid([['계절 말 재고', units(summary[good])],
          ['소비 충족률', report ? consumptionPercent(coverageRate(report, good)) : '—']])}</div>
        ${recordGrid([['물량 부족', known(shortfalls?.goods, units)], ['구매력 부족', known(shortfalls?.purchasingPower, units)]])}
        <details class="market-details">
          <summary>유통·생산 내역</summary>
          ${recordGrid([['도매 전 판매 가능량', known(item?.supply, units)], ['도매 전 구매 필요량', known(item?.demand, units)],
            ['소매 가능량', known(retail?.supply, units)], ['소매 필요량', known(retail?.demand, units)],
            ['소매 판매', known(item?.sold, units)], ['도매 유통', known(item?.wholesale, units)],
            ['생산', known(report?.made[good], units)], ['실제 소비', known(report?.used[good], units)],
            ['도매 단가', known(item?.wholesalePrice, coins)]])}
        </details>
      </article>`;
    }).join('')}</div>
    <p class="body-copy report-note">충족률은 필요량 대비 실제 소비량입니다. 소매에 필요한 물량 중 판매 가능량을 넘는 수량은 물량 부족, 판매 가능한 물량 중 구매 여력이 닿지 않은 수량은 구매력 부족입니다. —는 해당 기록이 없음을 뜻합니다.</p>
    <article class="panel spaced">${section('왕국의 자산')}
    ${recordGrid([['유통 화폐와 국고 합계', coins(summary.cash)], ['가구 보유 화폐', coins(summary.cash - state.treasury)],
      ['전체 토지', `${number(summary.land)}필지`], ['임대 중인 토지', `${number(summary.leased)}필지`],
      ['최근 계절의 임대료', report ? coins(report.rent) : '—'], ['최근 계절의 토지 매매', report ? `${number(report.landSales.length)}건` : '—']])}</article>`;
}

const PAGE_SIZE = 12;
const selectOptions = (items, current) => items.map(([value, label]) =>
  `<option value="${value}"${String(current) === String(value) ? ' selected' : ''}>${label}</option>`).join('');

function householdDetail(house, turn) {
  if (!house) return '<p class="empty">가구를 선택하면 재산과 계절 수지를 확인할 수 있습니다.</p>';
  const account = house.last;
  return `<div class="house-detail-title"><strong>${houseCode(house.id)}</strong><span>${CLASS_NAMES[house.social]} 계층</span></div>
    ${recordGrid([['가구원', `${number(house.members)}명`], ['직업', JOB_NAMES[house.job]],
      ['보유 현금', coins(house.cash)], ['토지 포함 자산', coins(house.cash + house.land * RULES.landPrice)],
      ['소유 토지', `${number(house.land)}필지`], ['임차 토지', `${number(house.leased)}필지`],
      ['임대해 준 토지', `${number(house.letOut)}필지`], ['생활 수준', `${number(house.level)}점`],
      ['만족도', `${number(house.satisfaction)}점`], ['식량 재고', `${number(house.stock.food)}개`],
      ['생활 물품 재고', `${number(house.stock.wares)}개`]])}
    <h3 class="detail-subheading">최근 계절 수지</h3>
    ${recordGrid([['세전 영업 순소득', turn ? coins(operatingIncome(account)) : '—'],
      ['판매 소득', coins(account.sales)], ['임대 소득', coins(account.rentIn)], ['도매 매입', coins(account.wholesale)],
      ['소매 소비 지출', coins(account.purchases)], ['임차료', coins(account.rentOut)], ['납부한 세금', coins(account.tax)],
      ['받은 구휼', coins(account.aid)], ['순저축', `${sign(account.savings)}닢`],
      ['식량 충족률', percent(house.coverage.food)], ['물품 충족률', percent(house.coverage.wares)]])}`;
}

function classOverview(state, summary, indicators) {
  return `<section class="panel">
    ${section('계층별 경제', `가구당 평균과 전체 토지 소유 비중입니다. 빈곤 기준은 계층 내 ${povertyCriterion}입니다.`)}
    <div class="class-cards">${ORDER.map((type) => {
      const group = summary.groups[type];
      const { income, poor } = indicators.groups[type];
      return `<article class="class-card">
        <h3><span class="class-dot class-${type}"></span>${CLASS_NAMES[type]} <small>${households(group.households)}</small></h3>
        ${recordGrid([['평균 보유 현금', coins(group.cash / group.households)],
          ['평균 토지 포함 자산', coins(group.wealth / group.households)],
          ['평균 영업 순소득', state.turn ? coins(income / group.households) : '—'],
          ['토지 소유 비중', percent(group.land / summary.land)],
          ['빈곤 가구 비율', percent(poor / group.households)],
          ['생활 수준 · 만족도', `${number(group.level / group.households)}점 · ${number(group.satisfaction / group.households)}점`]])}
        </article>`;
    }).join('')}</div>
    <p class="body-copy report-note">자산은 계절 말 보유 현금과 소유 토지의 기준가 합계입니다. 영업 순소득은 상품 판매와 임대 수입에서 도매 매입과 임차료를 뺀 세전 금액입니다.</p>
  </section>`;
}

function classHistory(state, selected) {
  const type = ORDER.includes(selected) ? selected : ORDER[0];
  const rows = state.reports.slice(0, 8).map((report) => {
    const group = report.groups[type];
    const income = reportIndicators(state, report)?.groups[type].income;
    return `<tr><th scope="row">${seasonName(report.turn - 1)}</th>
      <td>${coins(group.cash / group.households)}</td><td>${coins(group.wealth / group.households)}</td>
      <td>${income == null ? '—' : coins(income / group.households)}</td></tr>`;
  }).join('');
  return `<article class="panel">${section('계층별 경제 추이', '최근 8계절의 가구당 평균')}
    <div class="report-picker"><label for="trend-class">추이 계층</label>
      <select id="trend-class">${selectOptions(ORDER.map((key) => [key, CLASS_NAMES[key]]), type)}</select></div>
    ${rows ? `<table class="compact-table" aria-label="${CLASS_NAMES[type]} 계층의 계절별 경제 추이">
      <thead><tr><th scope="col">계절</th><th scope="col">보유 현금</th><th scope="col">토지 포함 자산</th><th scope="col">세전 순소득</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="body-copy report-note">—는 해당 계절에 기록된 소득이 없음을 뜻합니다.</p>` : emptyReport()}
  </article>`;
}

export function people(state, ui) {
  const summary = summarize(state);
  const indicators = householdIndicators(state.houses);
  const filtered = state.houses.filter((house) => (ui.classFilter === 'all' || house.social === ui.classFilter)
    && (ui.jobFilter === 'all' || house.job === ui.jobFilter));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  ui.peoplePage = Math.min(ui.peoplePage, pages);
  const slice = filtered.slice((ui.peoplePage - 1) * PAGE_SIZE, ui.peoplePage * PAGE_SIZE);
  const selected = state.houses.find((house) => house.id === ui.houseId);
  return `${heading('시민과 가구', '사회적 신분과 직업은 별도로 기록됩니다. 전체 인구 ' + number(summary.population) + '명 · ' + number(summary.households) + '가구')}
    ${classOverview(state, summary, indicators)}
    <div class="dashboard-pair class-trends spaced">
      ${classHistory(state, ui.trendClass)}
      <article class="panel">${section('직업별 가구')}${recordGrid(ORDER.map((type) => [JOB_NAMES[type], `${number(summary.occupations[type])}가구`]))}</article>
    </div>
    <div class="dashboard-pair people-pair spaced">
      <article class="panel">${section('가구 명부', `${number(filtered.length)}가구`)}
        <div class="house-filters">
          <div><label for="class-filter">계층</label><select id="class-filter">${selectOptions([['all', '전체 계층'], ...ORDER.map((type) => [type, CLASS_NAMES[type]])], ui.classFilter)}</select></div>
          <div><label for="job-filter">직업</label><select id="job-filter">${selectOptions([['all', '전체 직업'], ...ORDER.map((type) => [type, JOB_NAMES[type]])], ui.jobFilter)}</select></div>
        </div>
        <div class="house-list">
        ${slice.length ? slice.map((house) => `<button type="button" data-house="${house.id}" aria-pressed="${ui.houseId === house.id}">
          <strong>${houseCode(house.id)}</strong><span>${CLASS_NAMES[house.social]} · ${JOB_NAMES[house.job]}</span><span>${coins(house.cash)}</span><span aria-hidden="true">›</span></button>`).join('') : '<p class="empty">조건에 맞는 가구가 없습니다.</p>'}
        </div>
        <div class="pagination"><button type="button" class="button button-light" data-direction="previous" data-page="${ui.peoplePage - 1}" ${ui.peoplePage <= 1 ? 'disabled' : ''}>이전</button>
          <span>${ui.peoplePage} / ${pages}</span><button type="button" class="button button-light" data-direction="next" data-page="${ui.peoplePage + 1}" ${ui.peoplePage >= pages ? 'disabled' : ''}>다음</button></div>
      </article>
      <article class="panel household-detail" id="house-detail" tabindex="-1">${section('가구 상세')}${householdDetail(selected, state.turn)}</article>
    </div>`;
}

function lawChoices(key, options, current, active, title) {
  return `<fieldset class="panel law-card"><legend>${title}</legend>
    <p class="current-law">시행 중 <strong>${options[active][0]}</strong></p>
    <div class="choices">${Object.entries(options).map(([value, [label, copy]]) => `<label class="choice">
    <input type="radio" name="${key}" value="${value}" ${value === current ? 'checked' : ''}>
    <span><strong>${label}</strong><small>${copy}</small></span></label>`).join('')}</div></fieldset>`;
}

function policyList(changes) {
  return `<ul class="policy-list">${changes.map((change) =>
    `<li><strong>${change.label}</strong><span>${change.before} → ${change.after}</span></li>`).join('')}</ul>`;
}

export function policyComparison(state, ui = {}) {
  const changes = state.reports.filter((report) => report.lawsChanged);
  const title = section('정책 변경 전후', '정책을 시행하기 직전 계절과 시행 첫 계절을 비교합니다.');
  if (!changes.length) return `${title}<p class="empty">시행한 정책 변경 기록이 없습니다.</p>`;

  const after = changes.find((report) => report.turn === ui.policyTurn) ?? changes[0];
  const before = state.reports.find((report) => report.turn === after.turn - 1);
  const policies = after.insights?.policy;
  const rows = [
    ['국고 잔액', (report) => coins(report.treasury)],
    ['세금 수입', (report) => coins(report.tax)],
    ['구휼 지출', (report) => coins(report.relief)],
    ['현금 기준 빈곤 가구', (report) => households(report.poor)],
    ...GOODS.map((good) => [`${GOOD_NAMES[good]} 충족률`, (report) => consumptionPercent(coverageRate(report, good))]),
  ];
  return `${title}
    <div class="report-picker"><label for="policy-select">시행 계절</label><select id="policy-select">
      ${selectOptions(changes.map((report) => [report.turn, seasonName(report.turn - 1)]), after.turn)}</select></div>
    ${policies ? policyList(policyChanges(policies.before, policies.after))
      : '<p class="body-copy">이 계절에는 변경 여부만 기록되어 있습니다.</p>'}
    <table class="compact-table policy-table"><thead><tr><th scope="col">결산 지표</th>
      <th scope="col">시행 직전<small>${before ? seasonName(before.turn - 1) : '기록 없음'}</small></th>
      <th scope="col">시행 첫 계절<small>${seasonName(after.turn - 1)}</small></th></tr></thead><tbody>
      ${rows.map(([label, value]) => `<tr><th scope="row">${label}</th><td>${before ? value(before) : '—'}</td><td>${value(after)}</td></tr>`).join('')}
    </tbody></table>
    <p class="body-copy report-note">이 수치에는 정책 변경과 같은 시기에 일어난 생산량과 시장 상황의 변화도 함께 반영됩니다.</p>`;
}

export function laws(state, ui) {
  const { laws: next, appliedLaws: active } = state;
  const pending = policyChanges(active, next);
  return `${heading('법률과 정책', '변경을 저장하면 다음 턴 시작에 새 법이 적용됩니다.')}
    <section class="panel policy-pending">
      ${section('예정된 변경', pending.length ? `${seasonName(state.turn)} 시작에 시행합니다.` : '예정된 변경 사항이 없습니다.')}
      ${pending.length ? `<p class="body-copy">다음 턴에 시행할 변경 사항입니다. 시행 중인 값에서 예정된 값으로 표시합니다.</p>
      ${policyList(pending)}` : ''}
      <p class="body-copy">구휼 예산 시행 중 ${coins(active.budget)}${next.budget === active.budget ? '' : ` · 다음 계절 ${coins(next.budget)}`}</p>
    </section>
    <form id="laws-form">
      <fieldset class="panel law-card tax-card"><legend>조세법</legend>
        <p class="body-copy">계층별로 영업 순수입에 세율을 적용합니다. 토지 매매 대금은 과세 대상에서 제외됩니다.</p>
        <div class="tax-grid">${ORDER.map((type) => `<label>${CLASS_NAMES[type]} 세율
          <span class="input-unit"><input type="number" name="tax-${type}" value="${next.taxes[type]}" min="0" max="60" required inputmode="numeric"><span>%</span></span>
          <small>시행 중 ${active.taxes[type]}%</small></label>`).join('')}</div>
      </fieldset>
      <div class="law-grid">
        ${lawChoices('land', LAND_LAWS, next.land, active.land, '토지법')}
        ${lawChoices('labor', LABOR_LAWS, next.labor, active.labor, '노동법')}
        ${lawChoices('relief', RELIEF_LAWS, next.relief, active.relief, '구휼법')}
      </div>
      <div class="form-actions"><button class="button button-primary" type="submit">법률 변경 저장</button></div>
    </form>
    <article class="panel spaced" id="policy-comparison" tabindex="-1">${policyComparison(state, ui)}</article>`;
}

export function treasury(state) {
  const report = state.reports[0];
  return `${heading('국고와 예산', '조세 수입과 구휼 지출을 확인하고 계절 예산을 편성하세요.')}
    <div class="metrics treasury-metrics">
      ${metric('국고 잔액', state.treasury, '닢', '▣', report ? `전 계절 ${delta(report.treasuryChange, '닢')}` : '개국 예산')}
      ${metric('최근 조세 수입', report?.tax ?? 0, '닢', '↗', report ? seasonName(report.turn - 1) : '첫 결산 전')}
      ${metric('최근 구휼 지출', report?.relief ?? 0, '닢', '↘', report ? `${number(report.recipients)}가구 지원` : '첫 결산 전')}
    </div>
    <div class="dashboard-pair">
      <article class="panel">${section('계절 구휼 예산')}
      <form id="budget-form"><p class="body-copy">이 한도와 국고 잔액 안에서 구휼 자격을 충족한 가구에 보유 현금이 적은 순서로 지급합니다.</p>
        <label class="budget-field">다음 계절 한도<span class="input-unit"><input type="number" name="budget" min="0" max="${RULES.reliefMaximum}" value="${state.laws.budget}" required inputmode="numeric"><span>닢</span></span></label>
        <p class="body-copy">시행 중 ${coins(state.appliedLaws.budget)} · ${RELIEF_LAWS[state.appliedLaws.relief][0]}
          ${state.laws.budget === state.appliedLaws.budget ? '' : `<br>다음 계절 ${coins(state.laws.budget)}`}</p>
        <button class="button button-primary" type="submit">예산 변경 저장</button>
      </form></article>
      <article class="panel">${section('계층별 조세 수입', report ? seasonName(report.turn - 1) : '첫 결산 전')}
        ${recordGrid(ORDER.map((type) => [CLASS_NAMES[type], report ? coins(report.taxByClass[type]) : '—']))}
      </article>
    </div>`;
}

function reportHighlights(report, indicators) {
  const priceChanges = GOODS.filter((good) => report.market[good].price !== report.previousPrices[good])
    .map((good) => `${GOOD_NAMES[good]} ${coins(report.previousPrices[good])} → ${coins(report.market[good].price)}`);
  const shortage = GOODS.flatMap((good) => {
    const rate = coverageRate(report, good);
    if (rate === 1) return [];
    const retail = indicators?.retail?.[good];
    const difference = retail && retailShortfalls(retail, report.market[good].sold);
    return [`${GOOD_NAMES[good]} 충족률 ${consumptionPercent(rate)}${difference
      ? ` · 물량 부족 ${units(difference.goods)} · 구매력 부족 ${units(difference.purchasingPower)}` : ''}`];
  });
  const povertyChange = report.poorChange ? ` (전 계절 대비 ${sign(report.poorChange)}가구)` : ' (전 계절과 같음)';
  const materialShortage = indicators ? ` · 생활물자 부족 ${households(indicators.shortage.any)}` : '';
  const balance = report.treasuryChange
    ? `국고는 ${coins(Math.abs(report.treasuryChange))} ${report.treasuryChange > 0 ? '늘어' : '줄어'} ${coins(report.treasury)}이 되었습니다.`
    : `국고는 전 계절과 같은 ${coins(report.treasury)}입니다.`;
  return `<article class="panel season-highlights">
    ${section('이번 계절의 주요 변화')}
    <ul class="highlight-list">
      <li><strong>가구</strong><span>현금 기준 빈곤 ${households(report.poor)}${povertyChange}${materialShortage}</span></li>
      <li><strong>소비</strong><span>${shortage.length ? shortage.join('<br>') : '두 상품 모두 전체 필요량을 충족했습니다.'}</span></li>
      <li><strong>가격</strong><span>${priceChanges.length ? priceChanges.join(' · ') : `두 상품 모두 ${report.turn === 1 ? '개장 단가' : '전 계절 단가'}와 같습니다.`}</span></li>
      <li><strong>국고</strong><span>${balance}</span></li>
    </ul>
    ${report.lawsChanged ? `<button class="text-button" type="button" data-view="laws" data-policy-turn="${report.turn}">정책 변경 전후 보기 <span aria-hidden="true">→</span></button>` : ''}
  </article>`;
}

export function reports(state, ui) {
  if (!state.reports.length) return `${heading('계절 보고서', '완료된 계절의 경제와 사회 변화를 비교하세요.')}<article class="panel">${emptyReport()}</article>`;
  const report = state.reports.find((item) => item.turn === ui.reportTurn) ?? state.reports[0];
  const indicators = reportIndicators(state, report);
  return `${heading('계절 보고서', '완료된 계절의 경제와 사회 변화를 비교하세요.')}
    <div class="report-picker"><label for="report-select">계절 선택</label><select id="report-select">
      ${selectOptions(state.reports.map((item) => [item.turn, seasonName(item.turn - 1)]), report.turn)}</select></div>
    ${reportHighlights(report, indicators)}
    <div class="dashboard-pair spaced">
      <article class="panel">${section(`${seasonName(report.turn - 1)} 경제 결산`, report.lawsChanged ? '이 계절부터 변경된 법률이나 예산을 시행했습니다.' : '')}
      ${recordGrid([['세금 수입', coins(report.tax)], ['임대료', coins(report.rent)], ['구휼 지출', coins(report.relief)],
        ['지원 가구', `${number(report.recipients)}가구`], ['국고 잔액', coins(report.treasury)],
        ['국고 증감', `${sign(report.treasuryChange)}닢`], ['경작지', `${number(report.workedLand)}필지`], ['임차 경작지', `${number(report.leasedLand)}필지`]])}</article>
      <article class="panel">${section('시민 생활', `빈곤 기준은 계절 말 ${povertyCriterion}입니다.`)}
      ${recordGrid([['인구', `${number(report.population)}명`], ['평균 생활 수준', `${number(report.level)}점`],
        ['평균 만족도', `${number(report.satisfaction)}점`], ['만족도 변화', `${sign(report.satisfactionChange)}점`],
        ['빈곤 가구', households(report.poor)], ['생활물자 부족 가구', known(indicators?.shortage.any, households)],
        ['식량 부족 가구', known(indicators?.shortage.food, households)],
        ['생활 물품 부족 가구', known(indicators?.shortage.wares, households)]])}</article>
    </div>
    <article class="panel spaced">${section('생산과 소비')}
      <table class="compact-table"><thead><tr><th scope="col">상품</th><th scope="col">생산</th><th scope="col">소매</th><th scope="col">소비</th><th scope="col">재고</th><th scope="col">충족률</th></tr></thead>
      <tbody>${GOODS.map((good) => `<tr><th scope="row">${GOOD_NAMES[good]}</th><td>${number(report.made[good])}</td>
        <td>${number(report.market[good].sold)}</td><td>${number(report.used[good])}</td><td>${number(report.stock[good])}</td>
        <td>${consumptionPercent(coverageRate(report, good))}</td></tr>`).join('')}</tbody></table>
    </article>
    <div class="dashboard-pair spaced">
      <article class="panel">${section('직업 이동', `${number(report.moves.length)}가구`)}
        ${report.moves.length ? `<ul class="event-list">${report.moves.map((move) => `<li><span>${houseCode(move.id)}</span><strong>${JOB_NAMES[move.from]} → ${JOB_NAMES[move.to]}</strong></li>`).join('')}</ul>` : '<p class="empty">직업 이동이 없었습니다.</p>'}</article>
      <article class="panel">${section('토지 매매', `${number(report.landSales.length)}건`)}
        ${report.landSales.length ? `<ul class="event-list">${report.landSales.map((sale) => `<li><span>${houseCode(sale.seller)} → ${houseCode(sale.buyer)}</span><strong>${coins(sale.price)}</strong></li>`).join('')}</ul>` : '<p class="empty">토지 매매가 없었습니다.</p>'}</article>
    </div>`;
}
