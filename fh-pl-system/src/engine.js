/* ===== P&L engine: chart of accounts, divisions, calculations, variance ===== */
const DIVISIONS = [
  { k: 'RET', n: 'Retail', s: 'Retail' },
  { k: 'HOR', n: 'Horeca', s: 'Horeca' },
  { k: 'NAH', n: 'Nad Al Hamar', s: 'NAH' },
  { k: 'RAM', n: 'Ramba', s: 'Ramba' },
  { k: 'ECM', n: 'E-Commerce', s: 'E-Com' },
  { k: 'BAN', n: 'Baniyas Supermarket', s: 'Baniyas' },
  { k: 'RNT', n: 'Rent', s: 'Rent' },
  { k: 'SUP', n: 'Support Function', s: 'Support' },
  { k: 'AIR', n: 'Air Shipment', s: 'Air Ship.' },
  { k: 'MAD', n: 'Market Abu Dhabi Mina-1', s: 'Mina-1' },
  { k: 'BNS', n: 'Banana Store', s: 'Banana' },
  { k: 'RIP', n: 'Ripe Organic', s: 'Ripe' },
  { k: 'AGR', n: 'AGRINV', s: 'AGRINV' },
];
const DIV = Object.fromEntries(DIVISIONS.map(d => [d.k, d]));
const ALL_DIVS = DIVISIONS.map(d => d.k);

const ENTITIES = [
  { k: 'NRTC', n: 'NRTC', divs: ALL_DIVS, input: true },
  { k: 'MIRAK', n: 'Mirak', divs: ['RET', 'HOR', 'NAH', 'ECM', 'RNT', 'SUP'], input: true },
  { k: 'ELIM', n: 'Eliminations', divs: ALL_DIVS, input: true, note: 'Inter-company eliminations & consolidation adjustments' },
  { k: 'FHL', n: 'Consolidated (imported)', divs: ALL_DIVS, input: true, note: 'Use only for months where entity-level data is not available' },
];
const ENT = Object.fromEntries(ENTITIES.map(e => [e.k, e]));

const SCENARIOS = [
  { k: 'A', n: 'Actual' }, { k: 'B', n: 'Budget' }, { k: 'E', n: 'Estimation' }, { k: 'F', n: 'Forecast' },
];
const SCN = Object.fromEntries(SCENARIOS.map(s => [s.k, s]));
const COMPARES = [
  { k: 'LM', n: 'Last month' }, { k: 'B', n: 'Budget' }, { k: 'E', n: 'Estimation' }, { k: 'F', n: 'Forecast' }, { k: 'LY', n: 'Last year' },
];

// [code, name, section, statutory group]
const ACCOUNTS_RAW = [
  ['401101','Gross Sales','REV','Net Turnover (Sales)'],['401120','Internal Sales','REV','Net Turnover (Sales)'],['401119','Manual Sales','REV','Net Turnover (Sales)'],['401102','Sales Return','REV','Net Turnover (Sales)'],['401103','Sales Discount','REV','Net Turnover (Sales)'],['401121','Sales Discount Variable','REV','Net Turnover (Sales)'],['401122','Sales Discount Variable 2','REV','Net Turnover (Sales)'],['401123','Sales Adjustment Others','REV','Net Turnover (Sales)'],
  ['501101','Cost of Goods Sold','COGS','COGS'],['501103','Internal Cost','COGS','COGS'],['501102','Cost of Manual Purchase','COGS','COGS'],['501429','Sales Variance','COGS','COGS'],['501431','Inventory Adjustment Variance','COGS','COGS'],['501435','Damage & Shortage Exp','COGS','COGS'],['501440','Purchase Credit Foreign','COGS','COGS'],['401110','Purchase Variance Gain','COGS','COGS'],['501701','Cost Variance (Inventory Rounding)','COGS','COGS'],['501702','Reclassification Variance','COGS','COGS'],['401117','Share of Profit / Loss (Suppliers)','COGS','COGS'],['501104','Charges Estimation Difference','COGS','COGS'],['501105','Ramba Purchase Variance','COGS','COGS'],['401104','Ramba Discount Received','COGS','COGS'],['501305','Ramba Commission Expenses','COGS','COGS'],['Service Income','Service Income','COGS','COGS'],['501408','Packing Materials','COGS','COGS'],['501106','COGS Adjustment Others','COGS','COGS'],
  ['501201','Vehicle Repair Expenses','OPEX','Selling & distribution'],['501202','Vehicle Registration Fees','OPEX','Selling & distribution'],['501203','Vehicle Other Expenses','OPEX','Selling & distribution'],['501204','Salik Exp','OPEX','Selling & distribution'],['501205','Vehicle Tyre Expenses','OPEX','Selling & distribution'],['501206','Vehicle Hire Charges','OPEX','Selling & distribution'],['501207','Vehicle Fuel Expenses','OPEX','Selling & distribution'],['501208','Vehicle Washing Exp','OPEX','Selling & distribution'],['501308','Vehicle Stickers Fees','OPEX','Selling & distribution'],['501430','Vehicles Oil Exp (Material Cost)','OPEX','Selling & distribution'],['501443',"Gov't Service Fees",'OPEX','Government, professional & legal'],['501301','Rent Expenses','OPEX','Rent, utilities & communication'],['501302','Insurance Expenses','OPEX','Other administrative & general'],['501303','Trade License Expenses','OPEX','Government, professional & legal'],['501401','Salaries','OPEX','Salaries & related'],['501607','Brothers Salary','OPEX','Salaries & related'],['501402','Leave Salary Expenses','OPEX','Salaries & related'],['501403','Gratuity Expenses','OPEX','Salaries & related'],['501404','Air Ticket Expenses','OPEX','Salaries & related'],['501409','Pension Expense','OPEX','Salaries & related'],['501448','Medical Insurance','OPEX','Salaries & related'],['501405','Electricity & Water Expenses','OPEX','Rent, utilities & communication'],['501407','Advertisement Expenses','OPEX','Selling & distribution'],['501410','Repairs & Maintenance','OPEX','Other administrative & general'],['501411','Audit Fee','OPEX','Government, professional & legal'],['501412','Telephone & Fax Charges','OPEX','Rent, utilities & communication'],['501413','Fines & Penalties','OPEX','Other administrative & general'],['501414','Bank Charges','OPEX','Other administrative & general'],['501415','Visa & Work Permit Expenses','OPEX','Salaries & related'],['501416','Annual Maintenance Charges','OPEX','Other administrative & general'],['501417','Computer Maintenance','OPEX','Other administrative & general'],['501418','Business Development Expenses','OPEX','Selling & distribution'],['501419','Professional & Other Fees','OPEX','Government, professional & legal'],['501420','Postage & Courier Exp','OPEX','Other administrative & general'],['501422','Printing & Stationery','OPEX','Other administrative & general'],['501423','Camps Cleaning & Maintenance','OPEX','Other administrative & general'],['501438','Waste Collection Expenses','OPEX','Other administrative & general'],['501424','Clearing Expense for Customs','OPEX','Other administrative & general'],['501425','Staff Uniform','OPEX','Other administrative & general'],['501426','Staff Welfare','OPEX','Other administrative & general'],['501427','Small Tools and Equipment','OPEX','Other administrative & general'],['501428','Misc. Expenses','OPEX','Salaries & related'],['501432','Events Management Expenses','OPEX','Other administrative & general'],['501433','Cold Store Expenses','OPEX','Other administrative & general'],['501434','Production Unit Expenses','OPEX','Other administrative & general'],['501436','Fuel & Other Expenses (Al Shaya Intl Oman)','OPEX','Other administrative & general'],['501439','Sales Discount Variable 2 (Opex)','OPEX','Other administrative & general'],['501605','Discount & Other Income (Brothers)','OPEX','Other administrative & general'],['501442','Intercompany Service Charge','OPEX','Other administrative & general'],['501608','Carton Expenses - Brothers','OPEX','Other administrative & general'],['501603','Transportation Expenses (Brothers)','OPEX','Selling & distribution'],['501602','Hamali Expenses (Brothers)','OPEX','Other administrative & general'],['501750','Bad Debts','OPEX','Other administrative & general'],['990005','Customer Order Return Inspection','OPEX','Other administrative & general'],['501800','Depreciation','OPEX','Depreciation of PPE'],['501441','School Fees Exp','OPEX','Other administrative & general'],['501304','VAT Expenses','OPEX','Other administrative & general'],['501801','Amortisation of Key Money','OPEX','Amortisation of intangibles'],['501445','Depreciation on Lease Liabilities','OPEX','Depreciation on lease liability'],['501446','Interest on Lease Liabilities','OPEX','Finance cost'],['501450','Entertainment Expenses (Non-Employees)','OPEX','Other administrative & general'],
  ['401113','Rental Income','OTH','Rent income'],['Dividend Income','Dividend Income','OTH','Dividend income'],['501700','Realized Exchange Gains/Losses','OTH','FX gain / (loss)'],['401118','Adjustments Gain / (Loss)','OTH','Adjustments gain / (loss)'],['401111','Gain / (Loss) on Fixed Asset Disposal','OTH','Gain / (loss) on PPE disposal'],
  ['501444','Rent Division Recovery / Distribution of NP','ALLOC','Allocations'],['SFA','Support Function Allocation','ALLOC','Allocations'],
  ['ZAKAT','Zakat Expense','TAX','Tax'],['CT','Corporate Tax','TAX','Tax'],
];
const ACCOUNTS = ACCOUNTS_RAW.map(([c, n, s, g]) => ({ c, n, s, g }));
const ACC = Object.fromEntries(ACCOUNTS.map(a => [a.c, a]));
const SECTION_CODES = {};
ACCOUNTS.forEach(a => (SECTION_CODES[a.s] = SECTION_CODES[a.s] || []).push(a.c));
const DA_CODES = ['501800', '501801', '501445', '501446'];
const SECTIONS = [
  { k: 'REV', n: 'Revenue', total: 'NS', totalName: 'Net Sales' },
  { k: 'COGS', n: 'Cost of sales', total: 'COGS', totalName: 'Total COGS' },
  { k: 'OPEX', n: 'Operating expenses', total: 'OPEX', totalName: 'Total operating expenses' },
  { k: 'OTH', n: 'Other income', total: 'OTH', totalName: 'Total other income' },
  { k: 'ALLOC', n: 'Allocations', total: null },
  { k: 'TAX', n: 'Tax', total: null },
];
const STAT_GROUPS = (() => { const o = []; ACCOUNTS.forEach(a => { if (!o.find(x => x.g === a.g && x.s === a.s)) o.push({ s: a.s, g: a.g }); }); return o; })();

// Metrics. fav: +1 higher is better, -1 lower is better.
const METRICS = {
  NS: { n: 'Net Sales', fav: 1 }, COGS: { n: 'Total COGS', fav: -1 }, GP: { n: 'Gross Profit', fav: 1 }, GPP: { n: 'GP %', fav: 1, pct: true },
  OPEX: { n: 'Operating expenses', fav: -1 }, OTH: { n: 'Other income', fav: 1 }, NIBS: { n: 'Net income before allocation', fav: 1 },
  NIBT: { n: 'Net profit before tax', fav: 1 }, NBI: { n: 'Net business income', fav: 1 }, EBITDA: { n: 'EBITDA', fav: 1 },
};

const n0 = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const sumCodes = (acc, codes) => codes.reduce((s, c) => s + n0(acc && acc[c]), 0);

/** Lines for a single division's account map. */
function calcDiv(acc) {
  acc = acc || {};
  const NS = sumCodes(acc, SECTION_CODES.REV), COGS = sumCodes(acc, SECTION_CODES.COGS);
  const GP = NS - COGS, OPEX = sumCodes(acc, SECTION_CODES.OPEX), OTH = sumCodes(acc, SECTION_CODES.OTH);
  const NIBS = GP - OPEX + OTH;
  const NIBT = NIBS - n0(acc['501444']) - n0(acc.SFA);
  const NBI = NIBT - n0(acc.ZAKAT) - n0(acc.CT);
  const EBITDA = NIBT + sumCodes(acc, DA_CODES);
  return { NS, COGS, GP, GPP: NS ? GP / NS : null, OPEX, OPP: NS ? OPEX / NS : null, OTH, NIBS, NIBT, NBI, EBITDA, NPP: NS ? NIBT / NS : null };
}

/** values: {div: {code: n}} -> {divs: {div: lines}, total: lines, totalAcc: {code:n}} */
function calcSheet(values) {
  values = values || {};
  const divs = {}, totalAcc = {};
  ALL_DIVS.forEach(d => {
    divs[d] = calcDiv(values[d]);
    Object.entries(values[d] || {}).forEach(([c, v]) => (totalAcc[c] = n0(totalAcc[c]) + n0(v)));
  });
  return { divs, total: calcDiv(totalAcc), totalAcc };
}

/** Add several value maps together. */
function addValues(list) {
  const out = {};
  list.forEach(v => Object.entries(v || {}).forEach(([d, acc]) => {
    const o = (out[d] = out[d] || {});
    Object.entries(acc || {}).forEach(([c, x]) => (o[c] = n0(o[c]) + n0(x)));
  }));
  return out;
}

function prevPeriod(p, months = 1) {
  let [y, m] = p.split('-').map(Number); m -= months;
  while (m < 1) { m += 12; y--; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
/** Which (scenario, period) a comparison basis points at. */
function compareTarget(scn, period, cmp) {
  if (cmp === 'LM') return { scn, period: prevPeriod(period) };
  if (cmp === 'LY') return { scn, period: prevPeriod(period, 12) };
  return { scn: cmp, period };
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const periodLabel = p => { const [y, m] = p.split('-'); return `${MONTHS[+m - 1]}-${y.slice(2)}`; };
const periodLong = p => { const [y, m] = p.split('-'); return `${MONTHS_LONG[+m - 1]} ${y}`; };

/** GP bridge: rate effect and volume effect. */
function gpBridge(cur, cmp) {
  const rc = cur.NS ? cur.GP / cur.NS : 0, rb = cmp.NS ? cmp.GP / cmp.NS : 0;
  return { rate: (rc - rb) * cur.NS, volume: (cur.NS - cmp.NS) * rb, rc, rb, total: cur.GP - cmp.GP };
}

const fmtM = v => { const a = Math.abs(v) / 1e6; return (a >= 0.05 ? a.toFixed(1) : a >= 0.0005 ? (a * 1000).toFixed(0) + 'K' : '0') + (a >= 0.05 ? 'M' : ''); };
/** Auto remark in the style the team already uses. */
function autoRemark(metricName, divName, dTot, dN, dM, fav) {
  const dir = v => (v >= 0 ? 'up' : 'down');
  const parts = [];
  if (Math.abs(dN) >= 500) parts.push(`NRTC ${dir(dN)} ${fmtM(dN)}`);
  if (Math.abs(dM) >= 500) parts.push(`Mirak ${dir(dM)} ${fmtM(dM)}`);
  if (Math.abs(dTot) < 500 && !parts.length) return `${divName} ${metricName.toLowerCase()} in line.`;
  const good = (dTot >= 0) === (fav > 0);
  return `${divName} ${metricName.toLowerCase()} ${dir(dTot)} AED ${fmtM(dTot)}${parts.length ? ', driven by ' + parts.join(' and ') : ''}${good ? '' : ' (adverse)'}.`;
}

if (typeof module !== 'undefined') module.exports = { DIVISIONS, DIV, ALL_DIVS, ENTITIES, ENT, SCENARIOS, SCN, COMPARES, ACCOUNTS, ACC, SECTIONS, SECTION_CODES, STAT_GROUPS, METRICS, calcDiv, calcSheet, addValues, prevPeriod, compareTarget, periodLabel, periodLong, gpBridge, autoRemark, MONTHS };
