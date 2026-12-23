'use strict';
// Personal data copied from the user's own SmartPSX account (read on 2026-10-04).
// Prices: [symbol, name, price, prevClose, sector, volume|null]. prevClose = price where the daily change was not visible.
const STOCKS_DATA = [
  ['MEBL', 'Meezan Bank Limited', 548.79, 553.65, 'Banking', null], ['ENGROH', 'Engro Holdings Limited', 262.13, 262.71, 'Conglomerate', null],
  ['LUCK', 'Lucky Cement Limited', 410.56, 413.11, 'Cement', null], ['HUBC', 'The Hub Power Company Limited', 198.64, 198.96, 'Power', null],
  ['OGDC', 'Oil & Gas Development Company Limited', 314.62, 313.39, 'Energy', null], ['CPHL', 'Citi Pharma Ltd.', 71.86, 72.16, 'Pharma', null],
  ['SYS', 'Systems Limited', 115.84, 118.34, 'Technology', null], ['QTECH', 'Quantum Data Technologies Limited', 35.13, 36.13, 'Technology', null],
  ['ILP', 'Interloop Limited', 96.92, 97.38, 'Textile', null], ['ATRL', 'Attock Refinery Limited', 1189.43, 1187.48, 'Energy', 261399],
  ['FFC', 'Fauji Fertilizer Company Limited', 537.9, 537.9, 'Fertilizer', null], ['DCR', 'Dolmen City REIT', 39, 39, 'REIT', null],
  ['GAL', 'Ghandhara Automobiles Limited', 526.94, 526.94, 'Auto', null], ['GLAXO', 'GlaxoSmithKline Pakistan Limited', 312.18, 312.18, 'Pharma', null],
  ['IREIT', 'Image REIT', 7.82, 7.82, 'REIT', null], ['MARI', 'Mari Energies Limited', 635.22, 635.22, 'Energy', null],
  ['NATF', 'National Foods Limited', 332.99, 332.99, 'Food', null], ['UBL', 'United Bank Limited', 420.82, 420.82, 'Banking', null],
  ['CNERGY', 'Cnergyico PK Limited', 12.72, 12.72, 'Energy', null], ['SYM', 'Symmetry Group Limited', 11.74, 11.74, 'Technology', null],
  ['SPEL', 'SPEL Limited', 40.19, 40.19, 'Packaging', null], ['FABL', 'Faysal Bank Limited', 93.18, 93.18, 'Banking', null],
  ['IPAK', 'International Packaging Films Limited', 35.47, 35.47, 'Packaging', null], ['SEARL', 'The Searle Company Limited', 78.93, 78.93, 'Pharma', null],
  ['FCL', 'Fast Cables Limited', 27.07, 27.07, 'Cable', null], ['FZCM', 'Fazal Cloth Mills Limited', 272.25, 272.25, 'Textile', null],
  ['PAKOXY', 'Pakistan Oxygen Limited', 348.34, 348.34, 'Chemical', null],
  ['ABL', 'Allied Bank Limited', 169.73, 170.04, 'Banking', 22860], ['ABOT', 'Abbott Laboratories (Pakistan) Limited', 912.09, 915.16, 'Pharma', 3689],
  ['AGP', 'AGP Limited', 151.8, 152.8, 'Pharma', 40611], ['AHCL', 'Arif Habib Corporation Limited', 15.85, 15.79, 'Financial', 2608515],
  ['AICL', 'Adamjee Insurance Company Limited', 96.8, 94.28, 'Insurance', 2073699], ['AIRLINK', 'Air Link Communication Limited', 120.3, 120.94, 'Technology', 331295],
  ['AKBL', 'Askari Bank Limited', 104, 104.34, 'Banking', 6166557], ['APL', 'Attock Petroleum Limited', 571.3, 575.74, 'Energy', 41400],
  ['ATLH', 'Atlas Honda Limited', 1573.13, 1567.59, 'Auto', 1917], ['BAFL', 'Bank Alfalah Limited', 56.5, 56.47, 'Banking', 1017362],
  ['BAHL', 'Bank AL Habib Limited', 151.55, 152.51, 'Banking', 112846], ['BML', 'Bank Makramah Limited', 55.53, 56.17, 'Banking', 511973],
  ['BNWM', 'Bannu Woollen Mills Limited', 61.23, 61.2, 'Textile', 6714]
];
const KSE100_SYMS = ['MEBL', 'ENGROH', 'LUCK', 'HUBC', 'OGDC', 'SYS', 'ILP', 'ATRL', 'FFC', 'MARI', 'UBL', 'ABL', 'BAFL', 'BAHL', 'AKBL', 'APL', 'AICL', 'AIRLINK', 'FABL', 'NATF', 'CPHL'];

const T = (date, sym, type, qty, price, fee, pnl) => ({ date, sym, type, qty, price, fee, pnl });
const OPEN = (sym, qty, price) => ({ date: '2025-01-01', sym, type: 'BUY', qty, price, fee: 0, opening: true });

const PORTFOLIOS_DATA = [
  { id: 'ahl-main-old', name: 'Ahl main old', cash: 11413.55, deposits: 2178992.92, dayAdj: -17932.48,
    fixed: { realized: 609780.46, taxes: 219319.82, fees: 33100.49 },
    trades: [OPEN('ATRL', 526, 473.52), OPEN('FFC', 1879, 399.86), OPEN('DCR', 18623, 22.75), OPEN('GAL', 1839, 248.6), OPEN('GLAXO', 1667, 303.45),
      OPEN('HUBC', 5507, 169.44), OPEN('IREIT', 70000, 8.94), OPEN('LUCK', 1751, 389.04), OPEN('MARI', 1460, 568.27), OPEN('MEBL', 1567, 478.8),
      OPEN('NATF', 1542, 314.56), OPEN('OGDC', 2628, 230.42), OPEN('UBL', 1656, 374.97)],
    // Zakat-year dividends (since 18 Feb 2026) + everything earlier, so the total matches Rs 611,126.38
    dividends: [['FFC', 52288], ['HUBC', 42115], ['UBL', 36856], ['MEBL', 27776], ['MARI', 26629], ['DCR', 24022], ['MZNPETF', 22750], ['IREIT', 17600],
      ['OGDC', 11371], ['NATF', 10103], ['ILP', 10000], ['MIIETF', 5625], ['ATRL', 1225], ['SPEL', 843], ['PPL', 676], ['SAZEW', 640], ['FABL', 474], ['AVN', 260]]
      .map(([sym, amount]) => ({ sym, amount, date: null, note: 'Since 18 Feb 2026' })).concat([{ sym: 'Earlier years', amount: 319873.38, date: null, note: 'Before 18 Feb 2026' }]) },
  { id: 'ahl-d', name: 'AHL D', cash: 4433.25, deposits: 1432467.26, dayAdj: 0, fixed: {},
    trades: [T('2026-10-02', 'LUCK', 'BUY', 50, 413.01, 35.62), T('2026-10-02', 'ILP', 'BUY', 153, 97.57, 25.75), T('2026-10-01', 'HUBC', 'BUY', 150, 198.89, 51.46),
      T('2026-10-01', 'SYS', 'BUY', 168, 118.5, 34.34), T('2026-10-01', 'MEBL', 'BUY', 54, 553.94, 51.6), T('2026-09-14', 'ILP', 'BUY', 600, 98.3, 101.74),
      T('2026-09-14', 'AVN', 'SELL', 2827, 27.98, 136.45, -13752.64), T('2026-09-01', 'QTECH', 'BUY', 1075, 40.74, 75.59), T('2026-09-01', 'SYS', 'BUY', 853, 125.83, 185.15),
      T('2026-08-31', 'BECO', 'SELL', 3900, 4.69, 134.55, -1524.6), T('2026-08-22', 'AVN', 'BUY', 2827, 32.74, 159.67), T('2026-08-21', 'BECO', 'BUY', 1600, 4.95, 55.2),
      T('2026-08-18', 'CPHL', 'BUY', 1394, 76.38, 183.66), T('2026-08-18', 'BECO', 'BUY', 2300, 5.05, 79.35), T('2026-07-01', 'OGDC', 'BUY', 491, 322.23, 272.95),
      T('2026-07-01', 'HUBC', 'BUY', 881, 217.36, 330.33), T('2026-06-25', 'MEBL', 'BUY', 486, 518.94, 435.06), T('2026-06-17', 'ENGROH', 'BUY', 752, 272.64, 353.67),
      T('2026-06-01', 'LUCK', 'BUY', 435, 448.77, 336.75)], dividends: [] },
  { id: 'finqalab', name: 'Finqalab', cash: 34902.44, deposits: 0, dayAdj: -6402.85, fixed: {},
    trades: [T('2026-09-15', 'PAKOXY', 'BUY', 200, 344.42, 198.04), T('2026-09-15', 'FZCM', 'BUY', 250, 250, 179.69), T('2026-09-15', 'FCL', 'BUY', 2200, 26.85, 169.83),
      T('2026-09-14', 'SEARL', 'BUY', 1000, 78.4, 225.4), T('2026-09-14', 'SPEL', 'BUY', 1000, 41.77, 120.09), T('2026-09-14', 'MZNPETF', 'SELL', 8500, 17.2, 420.33, -30957.39),
      T('2026-09-14', 'MARI', 'BUY', 70, 648, 130.41), T('2026-09-14', 'MIIETF', 'SELL', 8500, 15.95, 389.78, -15371.8), T('2026-09-14', 'IPAK', 'BUY', 1500, 38.46, 165.86),
      T('2026-09-14', 'IREIT', 'SELL', 13080, 7.92, 451.26, -15107.25), T('2026-09-14', 'AIRLINK', 'SELL', 518, 123.36, 183.71, -14713.25),
      T('2026-09-01', 'SPEL', 'BUY', 630, 44.65, 80.87), T('2026-08-21', 'SPEL', 'BUY', 200, 45.65, 26.25), T('2026-08-21', 'FABL', 'BUY', 100, 96.1, 27.63),
      T('2026-08-21', 'AIRLINK', 'BUY', 150, 132, 56.93), T('2026-08-18', 'SPEL', 'BUY', 140, 46.22, 18.61), T('2026-08-18', 'MZNPETF', 'BUY', 500, 17.76, 25.53),
      T('2026-08-18', 'MARI', 'BUY', 9, 667, 17.26), T('2026-08-18', 'MIIETF', 'BUY', 500, 16.67, 23.97), T('2026-08-18', 'IREIT', 'BUY', 630, 7.99, 21.74),
      T('2026-08-18', 'FABL', 'BUY', 66, 98.34, 18.66), T('2026-08-18', 'AIRLINK', 'BUY', 48, 133.7, 18.45), T('2026-08-14', 'FABL', 'BUY', 250, 98, 70.44),
      T('2026-08-14', 'MARI', 'BUY', 60, 669.48, 115.49), T('2026-08-14', 'AIRLINK', 'BUY', 320, 162.46, 149.46), T('2026-08-14', 'SPEL', 'BUY', 1110, 52.86, 168.68),
      T('2026-08-14', 'SYM', 'BUY', 5000, 10.64, 153.01), T('2026-08-14', 'CNERGY', 'BUY', 6350, 8.41, 153.6), T('2026-08-14', 'IREIT', 'BUY', 12450, 9.06, 429.52),
      T('2026-08-14', 'MIIETF', 'BUY', 8000, 17.72, 407.65), T('2026-08-14', 'MZNPETF', 'BUY', 8000, 20.92, 481.13)], dividends: [] }
];

// Cash ledger of "Ahl main old" (latest 50 of 80 entries): [type, symbol, date, amount, balance, note]
const LEDGER_OLD = [
  ['Buy', 'MARI', '2026-10-01', -22672.24, 11413.55], ['Buy', 'GLAXO', '2026-10-01', -32056.68, 34085.79], ['Dividend', 'MARI', '2026-10-01', 22634.48, 66142.47],
  ['Capital Gains Tax', '', '2026-09-30', -3647.23, 43507.99, 'Pending · September 2026'], ['Dividend', 'MEBL', '2026-09-18', 8942, 47155.22],
  ['Buy', 'MARI', '2026-09-15', -48298.42, 38213.22], ['Buy', 'GLAXO', '2026-09-15', -172593.96, 86511.64], ['Buy', 'OGDC', '2026-09-15', -206014.76, 259105.6],
  ['Buy', 'MEBL', '2026-09-15', -109586.71, 465120.37], ['Buy', 'GLAXO', '2026-09-14', -301208.69, 574707.08],
  ['Reconciliation', '', '2026-09-14', 588676, 875915.77, 'Reconciled vs broker as of 2026-09-14'], ['Buy', 'MEBL', '2026-09-01', -29866.73, 287239.77],
  ['Deposit', '', '2026-08-17', 2190406.47, 317106.5], ['Buy', 'MARI', '2026-06-29', -49723.73, -1873299.97], ['Buy', 'OGDC', '2026-06-29', -50687.42, -1823576.24],
  ['Buy', 'OGDC', '2026-06-15', -3239.65, -1772888.82], ['Buy', 'OGDC', '2026-06-15', -16189.25, -1769649.17], ['Buy', 'MEBL', '2026-06-15', -41422.04, -1753459.92],
  ['Buy', 'OGDC', '2026-06-03', -4824.48, -1712037.88], ['Buy', 'MEBL', '2026-05-22', -7709.15, -1707213.4], ['Buy', 'MEBL', '2026-04-06', -7164.98, -1699504.25],
  ['Capital Gains Tax', '', '2026-03-31', -29328.31, -1692339.27, 'Confirmed · March 2026'], ['Buy', 'MEBL', '2026-03-30', -20032.51, -1663010.97],
  ['Buy', 'OGDC', '2026-03-27', -4804.01, -1642978.46], ['Buy', 'MARI', '2026-03-12', -122982.2, -1638174.45], ['Buy', 'OGDC', '2026-03-12', -55154.5, -1515192.25],
  ['Buy', 'OGDC', '2026-03-12', -15544.28, -1460037.75], ['Buy', 'OGDC', '2026-03-12', -41897.76, -1444493.47], ['Buy', 'MEBL', '2026-03-12', -63445.03, -1402595.71],
  ['Buy', 'MEBL', '2026-03-12', -100725.86, -1339150.68], ['Buy', 'MARI', '2026-03-04', -59689.4, -1238424.82], ['Buy', 'MEBL', '2026-03-04', -34137.13, -1178735.42],
  ['Buy', 'MEBL', '2026-03-04', -43564.25, -1144598.29], ['Buy', 'MEBL', '2026-03-04', -20035.41, -1101034.04],
  ['Capital Gains Tax', '', '2026-02-28', -18462.6, -1080998.63, 'Confirmed · February 2026'], ['Buy', 'MEBL', '2026-02-24', -55631.33, -1062536.03],
  ['Buy', 'MARI', '2026-02-20', -131226.54, -1006904.7], ['Buy', 'MARI', '2026-02-20', -33531.21, -875678.16], ['Buy', 'MARI', '2026-02-20', -79318.8, -842146.95],
  ['Buy', 'MARI', '2026-02-20', -65089.01, -762828.15], ['Buy', 'MEBL', '2026-02-20', -48147.11, -697739.14], ['Buy', 'MEBL', '2026-02-20', -47646.36, -649592.03],
  ['Buy', 'MEBL', '2026-02-20', -121168.98, -601945.67], ['Buy', 'MARI', '2026-02-13', -4121.81, -480776.69],
  ['CGT Refund', '', '2026-01-31', 405.39, -476654.88, 'NCCPL refund · cumulative YTD losses offset prior CGT charged this financial year'],
  ['Buy', 'OGDC', '2025-12-09', -4096.49, -477060.27], ['Capital Gains Tax', '', '2025-11-30', -12747.65, -472963.78, 'Confirmed · November 2025'],
  ['Buy', 'OGDC', '2025-11-25', -5492.61, -460216.14],
  ['CGT Refund', '', '2025-10-31', 547.22, -454723.53, 'NCCPL refund · cumulative YTD losses offset prior CGT charged this financial year'],
  ['Buy', 'MARI', '2025-10-07', -9174.54, -455270.74]
];

const DEDUCTIONS_OLD = { total: 252420.31, cgt: 105572.01, divTax: 113747.81, fees: 33100.49,
  byStock: [['GAL', 30932.17], ['FABL', 19033.54], ['BOP', 18818.17], ['HUBC', 17829.95], ['BFBIO', 16070.29], ['FFC', 15455.36], ['ILP', 12397.19], ['DCR', 11572.01],
    ['PSO', 10925.57], ['FECTC', 10752.68], ['UBL', 9529.25], ['MZNPETF', 8867.6], ['EFERT', 8427.76], ['MARI', 8245.35], ['IREIT', 7449], ['SCBPL', 7047.2], ['OGDC', 6726.2],
    ['MEBL', 6076.37], ['AIRLINK', 6063.74], ['NATF', 5555.51], ['PIAHCLA', 4628.39], ['POWER', 3079.77], ['COLG', 2952.21], ['SYM', 2945.98], ['PPL', 2699.08], ['SLGL', 2305.92],
    ['HBL', 2087.74], ['TELE', 1972.03], ['ATRL', 1789.06], ['MIIETF', 1683.88], ['FCCL', 1497.22], ['LUCK', 1350.27], ['POL', 1031.05], ['MLCF', 1005.3], ['ATLH', 982.62],
    ['NCL', 942.88], ['NBP', 930.51], ['GLAXO', 871.1], ['AVN', 866.76], ['NPL', 806.91], ['GWLC', 700], ['DGKC', 679], ['ACPL', 618.21], ['NETSOL', 585.09], ['SAZEW', 571.07],
    ['PRL', 435.92], ['AGTL', 410.72], ['SPEL', 392], ['GGL', 303.56], ['EXIDE', 224.63], ['WAVES', 205.31], ['MTL', 196.4], ['AHL', 155.01], ['BAFS', 67.99], ['NCPL', 25.83]] };

const ZAKAT = { next: '1st Ramadan 1448 AH', nextDate: '2027-02-08', last: '1st Ramadan 1447 AH', lastDate: '2026-02-18', value: 8050263 };
const ANALYTICS_AHLD = { grade: 'B+', score: 80, issues: 2, mine: 2.31, kse: -1.15, months: [['Jun \'26', 9.5], ['Jul \'26', -0.6], ['Aug \'26', -0.8], ['Sep \'26', -4.1], ['MTD', -1.2]] };
const KSE100 = { value: 168155.49, change: -0.29, points: -481.36 };
