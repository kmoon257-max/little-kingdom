export const VERSION = 2;
export const ORDER = ['farmer', 'artisan', 'merchant', 'landlord'];
export const GOODS = ['food', 'wares'];

export const CLASS_NAMES = {
  farmer: '농민', artisan: '장인', merchant: '상인', landlord: '귀족',
};
export const JOB_NAMES = {
  farmer: '농민', artisan: '장인', merchant: '상인', landlord: '지주',
};
export const GOOD_NAMES = { food: '식량', wares: '생활 물품' };
export const SEASONS = ['봄', '여름', '가을', '겨울'];

export const RULES = {
  households: {
    farmer: { count: 175, cash: 125, land: 3, food: 3, wares: 1, satisfaction: 68 },
    artisan: { count: 50, cash: 160, land: 0, food: 3, wares: 2, satisfaction: 72 },
    merchant: { count: 20, cash: 235, land: 0, food: 3, wares: 1, satisfaction: 76 },
    landlord: { count: 5, cash: 1100, land: 140, food: 4, wares: 2, satisfaction: 85 },
  },
  householdSize: 4,
  startTreasury: 2400,
  foodPerPerson: 3,
  waresPerPerson: 1,
  farmTarget: 6,
  foodPerPlot: 4,
  harvest: [1, 1.08, 1.22, 0.78],
  waresPerWorker: 6,
  productionStockFactor: 0.75,
  initialPrice: { food: 6, wares: 4 },
  priceLimit: { food: [4, 15], wares: [2, 24] },
  priceResponse: 0.60,
  priceSmoothing: 0.62,
  merchantDemandShare: 0.65,
  wholesaleRate: 0.84,
  merchantBudgetShare: 0.55,
  rentPerPlot: 1,
  landPrice: 34,
  buyerCashReserve: 110,
  sellerCashThreshold: 55,
  estateReserve: 30,
  maxSales: 20,
  reliefBelowCash: 90,
  reliefMaximum: 1000,
  reliefPerHousehold: { targeted: 12, broad: 20 },
  mobilityCooldown: 5,
  mobilityPremium: 13,
  maxMoves: 10,
  subsistenceWeight: 0.76,
  satisfactionMomentum: 0.68,
  reportLimit: 24,
};

export const DEFAULT_LAWS = {
  taxes: { farmer: 5, artisan: 8, merchant: 14, landlord: 28 },
  land: 'restricted',
  labor: 'guild',
  relief: 'targeted',
  budget: 320,
};

export const LAND_LAWS = {
  restricted: ['귀족 매입권', '귀족만 토지를 매입할 수 있습니다. 모든 가구는 보유지를 팔거나 임대할 수 있습니다.'],
  open: ['자유 거래', '모든 가구가 토지를 사고팔 수 있습니다. 경작지 확보 기회와 자산 집중 가능성이 함께 늘어납니다.'],
  frozen: ['매매 금지', '토지 매매를 중지합니다. 보유 토지의 경작과 임대는 계속됩니다.'],
};

export const LABOR_LAWS = {
  guild: ['길드 허가제', '농민과 장인 사이에서만 이동할 수 있습니다. 상업과 임대업 진입이 제한됩니다.'],
  open: ['자유 이동', '예상 소득과 진입 조건을 검토해 모든 직업으로 이동할 수 있습니다.'],
  fixed: ['직업 고정', '모든 가구의 직업 이동을 금지합니다. 생산 인력 배분이 유지됩니다.'],
};

export const RELIEF_LAWS = {
  off: ['지원 중단', '국고를 구휼에 사용하지 않습니다.'],
  targeted: ['빈곤 가구 지원', `세금과 임대료 정산 후 보유 현금이 ${RULES.reliefBelowCash}닢 미만이고 식량이나 생활 물품 소비가 부족한 가구에 최대 ${RULES.reliefPerHousehold.targeted}닢을 지급합니다. 예산 및 국고 한도를 적용합니다.`],
  broad: ['확대 지원', `세금과 임대료 정산 후 보유 현금이 ${RULES.reliefBelowCash}닢 미만인 가구에 최대 ${RULES.reliefPerHousehold.broad}닢을 지급합니다. 예산 및 국고 한도를 적용합니다.`],
};
